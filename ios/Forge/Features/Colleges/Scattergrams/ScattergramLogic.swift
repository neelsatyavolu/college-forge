import Foundation

/// The student's own point on every chart.
struct ScatterStudentMarker: Hashable, Sendable {
    let gpa: Double
    let sat: Int
    let origin: Origin

    enum Origin: Hashable, Sendable {
        case platform(ScatterPlatform)
        case profile
        /// One number from each.
        case both(ScatterPlatform)

        var label: String {
            switch self {
            case .platform(let platform): "from \(platform.name)"
            case .profile: "from your profile"
            case .both(let platform): "from \(platform.name) and your profile"
            }
        }
    }
}

/// How past applicants with numbers close to the student's did at one school (public/hub/scatter-near.js).
struct ScatterNearYou: Hashable, Sendable {
    let near: Int
    /// Only final results count: a deferral or an unknown result is neither an admit nor a denial.
    let decided: Int
    let accepted: Int
}

/// Early rounds that get their own symbol. Anything else plots as a circle.
enum ScatterRoundKind: String, Sendable {
    case ed = "ED", ea = "EA"
}

/// The visible ranges and grid lines of one chart.
struct ScatterChartDomain: Hashable, Sendable {
    let sat: ClosedRange<Int>
    let gpa: ClosedRange<Double>
    let satTicks: [Int]
    let gpaTicks: [Double]
}

/// What the screen shows, in web order (public/hub/Scattergrams.jsx): schools on the list first, then
/// saved schools that aren't on it. Both go best U.S. News rank first, unranked ones last by name.
struct ScattergramSections: Hashable, Sendable {
    let onList: [CollegeScattergram]
    /// Schools on the list with no data yet.
    let missing: [College]
    let others: [CollegeScattergram]
}

/// Scattergram rules shared with the website. Pure functions, so they're unit tested.
enum ScattergramLogic {
    static let maxSat = 1600
    /// Points draw in this order, so admits sit on top.
    private static let drawOrder: [ScatterOutcome] = [.denied, .deferred, .waitlisted, .accepted]

    /// First number in a profile field, e.g. "3.9/4.0" → 3.9, "1,500" → 1500, "—" → nil.
    static func firstNumber(_ text: String) -> Double? {
        let clean = text.replacingOccurrences(of: ",", with: "")
        guard let match = clean.firstMatch(of: #/\d+(\.\d+)?/#) else { return nil }
        return Double(match.output.0)
    }

    /// The platform's marker where it has a number, else the profile's unweighted GPA and SAT.
    static func studentMarker(doc: ScattergramDoc?, applicant: Applicant) -> ScatterStudentMarker? {
        let own = doc?.student
        let platform = doc?.source ?? .maia
        let gpa = own?.gpa ?? firstNumber(applicant.gpaUnweighted)
        let sat = own?.sat ?? firstNumber(applicant.sat).map { Int($0.rounded()) }
        guard let gpa, gpa <= 5, let sat, (400...maxSat).contains(sat) else { return nil }
        let origin: ScatterStudentMarker.Origin = switch (own?.gpa, own?.sat) {
        case (.some, .some): .platform(platform)
        case (nil, nil): .profile
        default: .both(platform)
        }
        return ScatterStudentMarker(gpa: gpa, sat: sat, origin: origin)
    }

    /// Round labels vary ("Early Decision II", "ED2", "REA", "Restrictive Early Action"), so match loosely.
    static func roundKind(_ round: String?) -> ScatterRoundKind? {
        let text = (round ?? "").lowercased()
        if text.contains(#/early decision|\bed\s*(i{1,2}|[12])?\b/#) { return .ed }
        if text.contains(#/early action|\b(r|sc)?ea\b/#) { return .ea }
        return nil
    }

    /// "ED 3 of 5 accepted · EA 1 of 4 accepted", or "" with no early applicants.
    static func roundSummary(_ points: [ScatterPoint]) -> String {
        [ScatterRoundKind.ed, .ea].compactMap { kind in
            let round = points.filter { roundKind($0.round) == kind }
            guard !round.isEmpty else { return nil }
            return "\(kind.rawValue) \(round.filter { $0.result == .accepted }.count) of \(round.count) accepted"
        }
        .joined(separator: " · ")
    }

    /// Past applicants within 0.1 GPA and 50 SAT of the student.
    static func nearYou(_ points: [ScatterPoint], student: ScatterStudentMarker) -> ScatterNearYou {
        let near = points.filter { point in
            guard let gpa = point.gpa, let sat = point.sat else { return false }
            return abs(gpa - student.gpa) <= 0.1 + 1e-9 && abs(sat - student.sat) <= 50
        }
        return ScatterNearYou(near: near.count, decided: near.filter { [.accepted, .denied, .waitlisted].contains($0.result) }.count,
                              accepted: near.filter { $0.result == .accepted }.count)
    }

    private static func nearText(_ college: CollegeScattergram, student: ScatterStudentMarker?) -> String {
        guard let student else { return "" }
        let near = nearYou(college.points, student: student)
        if near.near == 0 { return " · no one near you" }
        guard near.decided > 0 else { return "" }
        let percent = Int((Double(near.accepted) / Double(near.decided) * 100).rounded())
        return " · near you: \(near.accepted) of \(near.decided) accepted (\(percent)%)"
    }

    /// "42 applicants · 9 accepted (21%) · near you: 3 of 4 accepted (75%) · ED 3 of 5 accepted".
    static func headline(_ college: CollegeScattergram, student: ScatterStudentMarker? = nil) -> String {
        guard college.n > 0 else { return "No applicants from your school" }
        let percent = Int((Double(college.accepted) / Double(college.n) * 100).rounded())
        let rounds = roundSummary(college.points)
        return "\(college.n) applicants · \(college.accepted) accepted (\(percent)%)" + nearText(college, student: student) + (rounds.isEmpty ? "" : " · \(rounds)")
    }

    /// Points with both a GPA and an SAT, in drawing order.
    static func plotted(_ college: CollegeScattergram) -> [ScatterPoint] {
        let rank = { (p: ScatterPoint) in drawOrder.firstIndex(of: p.result) ?? -1 }
        return college.points
            .filter { $0.sat != nil && $0.gpa != nil }
            .enumerated()
            .sorted { rank($0.element) != rank($1.element) ? rank($0.element) < rank($1.element) : $0.offset < $1.offset }
            .map(\.element)
    }

    static func unplotted(_ college: CollegeScattergram) -> Int {
        college.points.filter { $0.sat == nil || $0.gpa == nil }.count
    }

    /// Fits the axes to the points and the student (with a minimum span) so the plot isn't mostly empty.
    static func domain(points: [ScatterPoint], student: ScatterStudentMarker?, gpaMax: Double? = nil) -> ScatterChartDomain {
        let sats = points.compactMap(\.sat) + (student.map { [$0.sat] } ?? [])
        let gpas = points.compactMap(\.gpa) + (student.map { [$0.gpa] } ?? [])
        let minSat = min(maxSat - 300, sats.min().map { Int((Double($0 - 20) / 100).rounded(.down)) * 100 } ?? Int.max)
        let maxGpa = max(gpaMax ?? 4, ((gpas.max() ?? 0) * 4).rounded(.up) / 4)
        let minGpa = min(maxGpa - 0.5, gpas.min().map { (($0 - 0.05) * 4).rounded(.down) / 4 } ?? .infinity)
        let satTicks = Array(stride(from: maxSat, through: minSat, by: -200).reversed())
        let gpaTicks = stride(from: minGpa, through: maxGpa + 1e-9, by: 0.25).map { ($0 * 100).rounded() / 100 }
        return ScatterChartDomain(sat: minSat...maxSat, gpa: minGpa...maxGpa, satTicks: satTicks, gpaTicks: gpaTicks)
    }

    static func sections(doc: ScattergramDoc, list: [College], query: String = "") -> ScattergramSections {
        let onListSlugs = Set(list.map(\.slug))
        let onList = list.compactMap { doc.colleges[$0.slug] }.sorted(by: byRank)
        let missing = list.filter { doc.colleges[$0.slug] == nil }
        let others = doc.colleges.values
            .filter { !onListSlugs.contains($0.slug) }
            .sorted(by: byRank)
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { return ScattergramSections(onList: onList, missing: missing, others: others) }
        let matches = { (c: CollegeScattergram) in c.name.localizedStandardContains(q) }
        return ScattergramSections(onList: onList.filter(matches), missing: [], others: others.filter(matches))
    }

    private static func byRank(_ a: CollegeScattergram, _ b: CollegeScattergram) -> Bool {
        let (ra, rb) = (a.rank ?? .max, b.rank ?? .max)
        return ra != rb ? ra < rb : a.name.localizedCompare(b.name) == .orderedAscending
    }

    /// "Imported 11/2/2026 · last 3 classes" ("Updated" for Scoir, which is only ever looked up live).
    static func importedLabel(_ doc: ScattergramDoc) -> String? {
        guard let date = doc.importedAt else { return nil }
        let day = date.formatted(date: .numeric, time: .omitted)
        return "\(doc.source == .scoir ? "Updated" : "Imported") \(day)" + (doc.classOfYears.map { " · last \($0) classes" } ?? "")
    }

    /// "You: SAT 1450, unweighted GPA 3.9 (from Maia). …"
    static func studentLine(_ marker: ScatterStudentMarker) -> String {
        let gpa = marker.gpa.formatted(.number.precision(.fractionLength(0...2)))
        return "You: SAT \(marker.sat), unweighted GPA \(gpa) (\(marker.origin.label)). Your school's history is a rough guide, not a prediction."
    }

    /// The chart's VoiceOver label.
    static func accessibilityLabel(_ college: CollegeScattergram) -> String {
        let summary = college.counts.sorted { $0.key < $1.key }.map { "\($0.value) \($0.key.lowercased())" }.joined(separator: ", ")
        return "\(college.name): GPA versus SAT for \(college.n) past applicants from your school (\(summary))"
    }
}
