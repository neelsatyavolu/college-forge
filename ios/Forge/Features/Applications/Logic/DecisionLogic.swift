import Foundation

/// Decision helpers that mirror public/hub/Decisions.jsx.
enum DecisionLogic {
    /// The outcomes a student can record from the Decisions screen.
    static let recordable: [AppStatus] = [.admitted, .denied, .waitlisted, .deferred]

    /// Guesses the outcome from the portal's words. Negative phrases are checked first:
    /// "Not admitted" contains "admitted".
    static func guess(_ text: String) -> AppStatus? {
        let rules: [(String, AppStatus)] = [
            (#"\b(not admitted|not accepted|not offered|deny|denied|rejected|not csu eligible|we regret|(unable to|cannot|can ?not|can['’]t|not able to) (offer|admit|accept)( you)?)\b"#, .denied),
            (#"\bwait ?list(ed)?\b"#, .waitlisted),
            (#"\bdefer(red)?\b"#, .deferred),
            (#"\b(admit|admitted|accept|accepted|congratulations|offered)\b"#, .admitted),
        ]
        return rules.first { text.range(of: $0.0, options: [.regularExpression, .caseInsensitive]) != nil }?.1
    }

    /// The outcome to show: the server's reading (nil when it found none clearly), or with an older server
    /// that sends no `result`, a guess from the portal's words.
    static func outcome(_ decision: DecisionView) -> AppStatus? {
        decision.hasServerResult ? decision.result : guess(decision.portalText)
    }

    /// Only the server's own reading of an opened decision may fill the screen with good news, never a guess.
    static func isConfirmedAdmission(_ decision: DecisionView) -> Bool {
        decision.state == .revealed && decision.hasServerResult && (decision.result == .admitted || decision.result == .committed)
    }

    /// A plain line on what a deferral or a waitlist means next (mirrors Decisions.jsx).
    static func resultNote(_ result: AppStatus?) -> String? {
        if result == .deferred {
            return "Your application moves to Regular Decision and gets read again with that pool. Send any new grades or news through the portal."
        }
        if result == .waitlisted { return "You're on the waitlist. Most schools ask you to opt in through the portal to stay on it." }
        return nil
    }

    /// Record buttons in display order: the suggested outcome first.
    static func recordOptions(suggested: AppStatus?) -> [AppStatus] {
        guard let suggested, recordable.contains(suggested) else { return recordable }
        return [suggested] + recordable.filter { $0 != suggested }
    }

    struct Sections: Equatable {
        var hidden: [TrackedApplication] = []
        var known: [TrackedApplication] = []
        var waiting: [TrackedApplication] = []
        var isEmpty: Bool { hidden.isEmpty && known.isEmpty && waiting.isEmpty }
    }

    static func sections(_ apps: [TrackedApplication]) -> Sections {
        Sections(
            hidden: apps.filter { $0.decision.state == .hidden },
            known: apps.filter { $0.decision.state == .revealed || $0.decision.state == .recorded },
            // A deferred school waits again, on its Regular Decision date, so it is listed here too.
            waiting: apps.filter { ($0.decision.state == .none && $0.stage == .waiting) || $0.status == .deferred }
                .sorted(by: byExpectedDecision)
        )
    }

    /// Soonest expected decision first, by release time within a day (a day with no time goes after the timed
    /// ones); schools with no date yet go last, then by name (public/hub/Decisions.jsx).
    static func byExpectedDecision(_ a: TrackedApplication, _ b: TrackedApplication) -> Bool {
        let da = a.expectedDecision.map(\.date).flatMap { $0.isEmpty ? nil : $0 } ?? "9999"
        let db = b.expectedDecision.map(\.date).flatMap { $0.isEmpty ? nil : $0 } ?? "9999"
        if da != db { return da < db }
        let ta = a.expectedDecision?.at.flatMap(DecisionsRelease.instant) ?? .distantFuture
        let tb = b.expectedDecision?.at.flatMap(DecisionsRelease.instant) ?? .distantFuture
        if ta != tb { return ta < tb }
        return a.name.localizedCaseInsensitiveCompare(b.name) == .orderedAscending
    }

    /// "Expected Mar 26, 4:00 PM PDT" in the student's own zone when the release time is known,
    /// "Expected Mar 28, going by last year", or "No decision date yet" (expectedText in Decisions.jsx).
    static func expectation(_ app: TrackedApplication, release: DecisionsRelease? = nil) -> String {
        guard let date = app.expectedDecision, !date.date.isEmpty else { return "No decision date yet" }
        let when = release?.at.map { $0.formatted(.dateTime.month(.abbreviated).day().hour().minute().timeZone(.specificName(.short))) }
            ?? ForgeDates.short(date.date)
        let basis = date.estimated ? ", going by last year" : release?.projected == true ? ", projected from past years" : ""
        return "Expected \(when)\(basis)"
    }

    /// The Still waiting line: a deferral is read again with Regular Decision.
    static func waitingLine(_ app: TrackedApplication, release: DecisionsRelease? = nil) -> String {
        let expected = expectation(app, release: release)
        return app.status == .deferred ? "Deferred to Regular Decision · \(expected)" : expected
    }

    /// "Open Wolverine Access", or "Open the portal" when the school's portal has no name.
    static func portalLabel(_ app: TrackedApplication) -> String {
        "Open \(app.portalName.isEmpty ? "the portal" : app.portalName)"
    }

    /// Whether "Research decisions" has anything to look up: a deferral, or a school with no decision yet.
    static func researchable(_ apps: [TrackedApplication]) -> Bool {
        apps.contains { $0.status == .deferred || ($0.decision.state == .none && ($0.stage == .waiting || $0.stage == .working)) }
    }

    /// The copilot prompt behind "Research decisions" (RESEARCH_PROMPT in Decisions.jsx, word for word).
    static let researchPrompt = "Research when my decisions come out. Call get_decision_dates, then for each school still waiting (skip ones already saved with a source unless the date is only an estimate; a deferred school waits on its Regular Decision date, so research that one), search the school's admissions site and reliable news for this cycle's release date and time for my round. If it isn't announced, project it from the last two or three cycles and save it with projected: true. Give a time and its IANA time zone only when the school or a reliable report states one; if you're unsure of the time, save just the day. Save each with set_decision_release and its source_url, then list what you found in a short table: school, date, time, and whether it's announced or projected."
}
