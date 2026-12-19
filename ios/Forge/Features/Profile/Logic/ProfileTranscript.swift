import Foundation

/// The high school transcript and dual-enrollment math. A port of lib/hs-transcript.ts (gradePoints,
/// transcriptGpa, transcriptGpaByYear), lib/dual-enrollment.ts (collegeGpa) and the summary lines in
/// public/hub/Profile.jsx, so the numbers match the web to the cent.
enum ProfileTranscript {
    static let maxClasses = 80
    static let maxCollegeCourses = 40
    static let years = ["9", "10", "11", "12"]

    /// "plus_minus" (the default) or "letter_only", with the web's labels.
    static let methods: [(value: String, label: String)] = [
        ("plus_minus", "Counts plus and minus (A- = 3.7)"),
        ("letter_only", "Whole letters only (A- = 4.0)"),
    ]
    static let levels: [(value: String, label: String)] = [
        ("regular", "Regular"), ("honors", "Honors"), ("ap", "AP"), ("ib", "IB"), ("college", "College (dual enrollment)"),
    ]
    /// Level tags shown beside a class, in the order the summary counts them.
    static let levelTags: [(value: String, label: String)] = [("honors", "Honors"), ("ap", "AP"), ("ib", "IB"), ("college", "College")]

    static func yearLabel(_ year: String) -> String { "\(year)th grade" }

    /// The saved method, or "plus_minus" for anything else (as the web reads it).
    static func method(_ saved: String?) -> String { saved == "letter_only" ? "letter_only" : "plus_minus" }

    private static let letter: [String: Double] = [
        "A+": 4, "A": 4, "A-": 3.7, "B+": 3.3, "B": 3, "B-": 2.7, "C+": 2.3, "C": 2, "C-": 1.7, "D+": 1.3, "D": 1, "D-": 0.7, "F": 0,
    ]
    private static let whole: [Character: Double] = ["A": 4, "B": 3, "C": 2, "D": 1, "F": 0]

    /// 4.0 points for one grade; nil for P, in progress or unreadable. letter_only ignores the sign.
    static func gradePoints(_ grade: String?, method: String? = nil) -> Double? {
        let g = (grade ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let letterOnly = method == "letter_only"
        if let p = letter[g] { return letterOnly ? g.first.flatMap { whole[$0] } : p }
        guard g.range(of: #"^\d{1,3}(\.\d+)?$"#, options: .regularExpression) != nil, let n = Double(g), n <= 100 else { return nil }
        if letterOnly { return n >= 90 ? 4 : n >= 80 ? 3 : n >= 70 ? 2 : n >= 65 ? 1 : 0 }
        let table: [(Double, Double)] = [(93, 4), (90, 3.7), (87, 3.3), (83, 3), (80, 2.7), (77, 2.3), (73, 2), (70, 1.7), (65, 1)]
        return table.first { n >= $0.0 }?.1 ?? 0
    }

    /// Unweighted 4.0 GPA over every graded class, two decimals; nil without graded classes.
    static func gpa(_ list: [TranscriptClass], method: String? = nil) -> String? {
        let points = list.compactMap { gradePoints($0.grade, method: method) }
        guard !points.isEmpty else { return nil }
        return fixed2(points.reduce(0, +) / Double(points.count))
    }

    /// The same GPA for each school year that has graded classes.
    static func gpaByYear(_ list: [TranscriptClass], method: String? = nil) -> [String: String] {
        var out: [String: String] = [:]
        for y in years { out[y] = gpa(list.filter { $0.year == y }, method: method) }
        return out
    }

    /// "7 classes · 1 Honors · 3 AP · 3.60 unweighted from these grades", as the web's Transcript panel says it.
    static func summary(_ list: [TranscriptClass], method: String?) -> String {
        var line = "\(list.count) class\(list.count == 1 ? "" : "es")"
        for tag in levelTags {
            let n = list.filter { $0.level == tag.value }.count
            if n > 0 { line += " · \(n) \(tag.label)" }
        }
        if let gpa = gpa(list, method: method) {
            line += " · \(gpa) unweighted from these grades" + (method == "letter_only" ? ", whole letters (A- = 4.0)" : "")
        }
        return line
    }

    /// The level tag beside a class, only when the name doesn't already say it ("AP Calculus BC" needs no "AP").
    static func tag(for c: TranscriptClass) -> String? {
        guard let label = levelTags.first(where: { $0.value == c.level })?.label,
              !c.course.lowercased().contains(label.lowercased()) else { return nil }
        return label
    }

    // MARK: College courses

    private static let collegePoints = letter

    /// Unit-weighted GPA of the letter-graded courses (pass/no pass and in-progress left out), or nil.
    static func collegeGpa(_ list: [DualCourse]) -> String? {
        var points = 0.0, units = 0.0
        for c in list {
            guard let p = collegePoints[(c.grade ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased()],
                  let u = parseFloat(c.units), u > 0 else { continue }
            points += p * u
            units += u
        }
        return units > 0 ? fixed2(points / units) : nil
    }

    /// "2 courses · 9 units · college GPA 3.78".
    static func collegeSummary(_ list: [DualCourse]) -> String {
        let units = list.reduce(0.0) { $0 + (parseFloat($1.units) ?? 0) }
        var line = "\(list.count) course\(list.count == 1 ? "" : "s")"
        if units != 0 { line += " · \(number((units * 10).rounded() / 10)) units" }
        if let gpa = collegeGpa(list) { line += " · college GPA \(gpa)" }
        return line
    }

    // MARK: JavaScript number helpers

    /// JavaScript's `toFixed(2)` for a non-negative number: rounds the exact binary value, ties up.
    static func fixed2(_ x: Double) -> String {
        let exact = String(format: "%.60f", x)
        guard let dot = exact.firstIndex(of: ".") else { return exact }
        var digits = Array(exact[..<dot]) + Array(exact[exact.index(after: dot)...].prefix(3))
        let roundUp = (digits.removeLast().wholeNumberValue ?? 0) >= 5
        if roundUp {
            var i = digits.count - 1
            while i >= 0 {
                if digits[i] == "9" { digits[i] = "0"; i -= 1 } else { digits[i] = Character(String((digits[i].wholeNumberValue ?? 0) + 1)); break }
            }
            if i < 0 { digits.insert("1", at: 0) }
        }
        let s = String(digits)
        return "\(s.dropLast(2)).\(s.suffix(2))"
    }

    /// JavaScript's `parseFloat`: the leading number in the text, or nil.
    static func parseFloat(_ text: String?) -> Double? {
        let t = (text ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard let r = t.range(of: #"^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?"#, options: .regularExpression) else { return nil }
        return Double(t[r])
    }

    /// A number the way JavaScript prints it: 9 not 9.0.
    static func number(_ x: Double) -> String {
        x == x.rounded() && abs(x) < 1e15 ? String(Int(x)) : String(x)
    }
}
