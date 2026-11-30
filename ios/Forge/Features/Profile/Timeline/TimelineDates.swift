import Foundation

/// yyyy-mm-dd arithmetic for the Timeline, done on the calendar date alone (noon UTC) like
/// public/hub/timeline-plan.js, so results never shift with the device's time zone.
enum TimelineDates {
    static let months = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
                         "October", "November", "December"]

    private static let calendar: Calendar = {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC") ?? .gmt
        return cal
    }()

    /// Matches `^\d{4}-\d{2}-\d{2}$` (the web's isDate), nothing more.
    static func isDate(_ value: String?) -> Bool {
        guard let value, value.count == 10 else { return false }
        return value.enumerated().allSatisfy { index, ch in
            index == 4 || index == 7 ? ch == "-" : ch.isASCII && ch.isNumber
        }
    }

    private static func noon(_ iso: String) -> Date? {
        let parts = iso.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        return calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12))
    }

    private static func iso(_ date: Date) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    static func addDays(_ iso: String, _ days: Int) -> String {
        guard let date = noon(iso), let moved = calendar.date(byAdding: .day, value: days, to: date) else { return iso }
        return self.iso(moved)
    }

    static func dayDiff(_ from: String, _ to: String) -> Int {
        guard let a = noon(from), let b = noon(to) else { return 0 }
        return Int((b.timeIntervalSince(a) / 86_400).rounded())
    }

    /// 0 = Monday … 6 = Sunday.
    static func weekdayIndex(_ iso: String) -> Int {
        guard let date = noon(iso) else { return 0 }
        return (calendar.component(.weekday, from: date) + 5) % 7
    }

    static func mondayOf(_ iso: String) -> String { addDays(iso, -weekdayIndex(iso)) }

    /// "Nov 1".
    static func shortDate(_ iso: String) -> String {
        let parts = iso.split(separator: "-")
        guard parts.count == 3, let month = Int(parts[1]), (1...12).contains(month), let day = Int(parts[2]) else { return iso }
        return "\(months[month - 1].prefix(3)) \(day)"
    }

    /// "Fri".
    static func weekday(_ iso: String) -> String {
        ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][weekdayIndex(iso)]
    }

    /// "November 2026" for "2026-11".
    static func monthLabel(_ key: String) -> String {
        guard key.count >= 7, let month = Int(key.dropFirst(5).prefix(2)), (1...12).contains(month) else { return key }
        return "\(months[month - 1]) \(key.prefix(4))"
    }

    /// "today", "tomorrow", "in 5 days", "3 days ago".
    static func daysLabel(_ n: Int) -> String {
        n == 0 ? "today" : n == 1 ? "tomorrow" : n < 0 ? "\(-n) days ago" : "in \(n) days"
    }

    /// "Friday, Nov 27", with "Today · " or "Tomorrow · " in front when it is.
    static func dayHeading(_ iso: String, today: String) -> String {
        let long = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][weekdayIndex(iso)]
        let label = "\(long), \(shortDate(iso))"
        switch dayDiff(today, iso) {
        case 0: return "Today · \(label)"
        case 1: return "Tomorrow · \(label)"
        default: return label
        }
    }

    static func plural(_ n: Int, _ word: String) -> String { "\(n) \(word)\(n == 1 ? "" : "s")" }

    /// JavaScript's `localeCompare` for the plain names the Timeline sorts by.
    static func localeOrder(_ a: String, _ b: String) -> ComparisonResult {
        a.compare(b, options: [], range: nil, locale: Locale(identifier: "en_US"))
    }
}

/// Which school deadlines are aid, scholarship or admission dates. Mirrors public/hub/deadline-plan.js
/// (`deadlineTone`, `aidKind`, `aidForm`, `showsDeadline`) on top of `UpcomingDeadlines.kind(of:)`.
enum TimelineDeadlineKinds {
    enum AidKind: String, Hashable, Sendable { case aid, scholarship }

    /// An aid or scholarship date's form, with a line on what it is.
    struct AidForm: Hashable, Sendable {
        let id: String
        let form: String
        let note: String
    }

    static let aidForms: [AidForm] = [
        AidForm(id: "fafsa", form: "FAFSA", note: "The federal form for grants, loans and work-study. Free at studentaid.gov."),
        AidForm(id: "css", form: "CSS Profile", note: "The College Board form many private colleges use for their own grants. Fee waivers for many families."),
        AidForm(id: "school", form: "School aid form", note: "The school's own date for need-based aid. Filing by it keeps you in line for its grant money."),
    ]
    static let scholarshipForm = AidForm(id: "scholarship", form: "Scholarship",
                                         note: "Merit money. Some schools need a separate application, or an early round, to be considered.")

    static func aidKind(_ plan: String) -> AidKind? {
        AidKind(rawValue: UpcomingDeadlines.kind(of: plan))
    }

    static func aidForm(_ plan: String) -> AidForm? {
        switch aidKind(plan) {
        case nil: return nil
        case .scholarship: return scholarshipForm
        case .aid:
            if plan.range(of: "fafsa", options: .caseInsensitive) != nil { return aidForms[0] }
            if plan.range(of: "css", options: .caseInsensitive) != nil { return aidForms[1] }
            return aidForms[2]
        }
    }

    /// Aid dates hide when the student isn't applying for aid, scholarship dates when they said no to merit aid.
    static func shows(_ plan: String, needAid: Bool, wantsMerit: Bool) -> Bool {
        switch aidKind(plan) {
        case .aid: return needAid
        case .scholarship: return wantsMerit
        case nil: return true
        }
    }

    /// The chip label: "Aid", "$", "Program", "Docs", or the round ("ED", "REA", "EA", "Rolling", "Priority", "RD").
    static func toneLabel(_ plan: String) -> String {
        switch UpcomingDeadlines.kind(of: plan) {
        case "aid": return "Aid"
        case "scholarship": return "$"
        case "program": return "Program"
        case "docs": return "Docs"
        default: return roundLabel(plan)
        }
    }

    private static func roundLabel(_ plan: String) -> String {
        let tokens = UpcomingDeadlines.roundTokens(plan)
        func has(_ pattern: String) -> Bool { plan.range(of: pattern, options: .caseInsensitive) != nil }
        if has("early decision") || tokens.contains(where: { $0.hasPrefix("ED") }) { return "ED" }
        if has("restrictive") || tokens.contains("REA") || tokens.contains("SCEA") { return "REA" }
        if has("early action") || tokens.contains(where: { $0.hasPrefix("EA") }) { return "EA" }
        if has("rolling") { return "Rolling" }
        if has("priority") { return "Priority" }
        return "RD"
    }

    /// An admission round (ED, EA, RD, Rolling, Priority…), not an aid, program or materials date.
    static func isApplicationRound(_ plan: String) -> Bool {
        UpcomingDeadlines.kind(of: plan) == "round"
    }
}
