import Foundation

/// What the synced calendar carries and how its events read (lib/calendar-prefs.ts, public/hub/CalendarOptions.jsx).
/// Also applies to the .ics download.
struct MoreCalendarPrefs: Decodable, Hashable, Sendable {
    var include: [String: Bool]
    /// "school-first" or "type-first".
    var titles: String
    /// "full" or "short".
    var names: String
    /// 0 (off), 1, 3, 7 or 14.
    var deadlineReminderDays: Int
    /// -1 (off), 0, 15 or 60.
    var decisionAlertMinutes: Int

    /// DEFAULT_CALENDAR_PREFS: everything on, "Stanford — decision", full names, 3-day reminder, alert on release.
    static let defaults = MoreCalendarPrefs(
        include: Dictionary(uniqueKeysWithValues: kinds.map { ($0.key, true) }),
        titles: "school-first", names: "full", deadlineReminderDays: 3, decisionAlertMinutes: 0
    )

    static let kinds: [(key: String, label: String)] = [
        ("deadlines", "Application deadlines"),
        ("decisions", "Decision dates"),
        ("estimatedDecisions", "Estimated decision dates"),
        ("followUps", "To-dos with a due date"),
        ("interest", "Interviews and visits"),
        ("milestones", "Key dates"),
        ("shortlist", "Shortlist deadlines"),
        ("scholarships", "Scholarships"),
        ("recommendations", "Rec letters"),
    ]

    static let titleOptions: [(value: String, label: String)] = [("school-first", "Stanford — decision"), ("type-first", "Decision: Stanford")]
    static let nameOptions: [(value: String, label: String)] = [("full", "Full names"), ("short", "Short names")]
    static let reminderOptions: [(value: Int, label: String)] = [
        (0, "None"), (1, "1 day before"), (3, "3 days before"), (7, "1 week before"), (14, "2 weeks before"),
    ]
    static let alertOptions: [(value: Int, label: String)] = [
        (-1, "None"), (0, "When it's released"), (15, "15 minutes before"), (60, "1 hour before"),
    ]

    func includes(_ kind: String) -> Bool { include[kind] ?? true }

    /// The feed footer's reminder sentence, following the chosen reminder.
    var reminderSentence: String {
        guard deadlineReminderDays > 0,
              let label = Self.reminderOptions.first(where: { $0.value == deadlineReminderDays })?.label else {
            return "Application deadlines have no reminder."
        }
        return "Application deadlines get a reminder \(label)."
    }
}

extension MoreCalendarPrefs {
    private enum CodingKeys: String, CodingKey { case include, titles, names, deadlineReminderDays, decisionAlertMinutes }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let d = Self.defaults
        include = d.include.merging(c.dictionary(.include, of: Bool.self)) { _, saved in saved }
        titles = c.string(.titles, d.titles)
        names = c.string(.names, d.names)
        deadlineReminderDays = c.int(.deadlineReminderDays, d.deadlineReminderDays)
        decisionAlertMinutes = c.int(.decisionAlertMinutes, d.decisionAlertMinutes)
    }
}

/// GET/POST /api/workspace/calendar reply: the link (or null) plus the calendar settings.
struct MoreCalendarReply: Decodable, Sendable {
    var data: CalendarFeedLink?
    var prefs: MoreCalendarPrefs?
}

extension MoreCalendarReply {
    private enum CodingKeys: String, CodingKey { case data, prefs }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        data = c.optional(CalendarFeedLink.self, .data)
        prefs = c.optional(MoreCalendarPrefs.self, .prefs)
    }
}

extension APIClient {
    /// GET /api/workspace/calendar with the settings the plain `calendarFeed()` leaves out.
    func moreCalendar() async throws -> MoreCalendarReply {
        try await get("/api/workspace/calendar", as: MoreCalendarReply.self)
    }

    /// POST {action: "prefs", prefs}: only the fields given change.
    func moreSaveCalendarPrefs(_ change: [String: JSONValue]) async throws -> MoreCalendarPrefs? {
        let body: [String: JSONValue] = ["action": "prefs", "prefs": .object(change)]
        return try await post("/api/workspace/calendar", body: body, as: MoreCalendarReply.self).prefs
    }
}
