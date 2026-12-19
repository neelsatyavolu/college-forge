import Foundation

/// The release countdown on Decisions (ReleaseCountdown in public/hub/Decisions.jsx): schools whose decision
/// comes out within 12 hours get a ticking clock, and Forge checks their portals the moment it ends, then
/// every 30 seconds for half an hour while the screen is open.
enum DecisionCountdown {
    /// Releases this close get a live countdown.
    static let window: TimeInterval = 12 * 60 * 60
    /// After the release, how long the screen keeps checking while nothing has posted.
    static let after: TimeInterval = 30 * 60
    static let retry: TimeInterval = 30
    /// The first check waits this long past zero: portals often post a few seconds late, and clocks drift.
    static let firstCheck: TimeInterval = 5
    /// A screen opened after the release lets the server's own check (a minute after it) go first.
    static let serverFirst: TimeInterval = 90

    /// Schools released at the same moment.
    struct Group: Equatable {
        let at: Date
        let apps: [TrackedApplication]
        var checkable: Bool { apps.contains { $0.login != nil } }
        var checkableIds: [String] { apps.filter { $0.login != nil }.map(\.id) }
    }

    /// One release's checks so far.
    struct Run: Equatable {
        var checking = false
        var tries = 0
        var nextAt: Date?
        var failed: [String] = []
        var error = ""
    }

    /// Waiting schools with a release time in the next 12 hours (or the last half hour), grouped by that moment.
    static func groups(_ waiting: [TrackedApplication], releases: [String: DecisionsRelease], now: Date) -> [Group] {
        var byTime: [Date: [TrackedApplication]] = [:]
        for app in waiting {
            guard let at = releases[app.id]?.at else { continue }
            let left = at.timeIntervalSince(now)
            guard left <= window, -left < after else { continue }
            byTime[at, default: []].append(app)
        }
        return byTime.keys.sorted().map { Group(at: $0, apps: byTime[$0] ?? []) }
    }

    /// "03:07:09" for the time left, never negative.
    static func clock(_ seconds: TimeInterval) -> String {
        let s = wholeSeconds(seconds)
        return "\(pad(s / 3600)):\(pad(s / 60 % 60)):\(pad(s % 60))"
    }

    /// "0:25" for the wait until the next check.
    static func shortWait(_ seconds: TimeInterval) -> String {
        let s = wholeSeconds(seconds)
        return "\(s / 60):\(pad(s % 60))"
    }

    /// "A", "A and B", "A, B and C".
    static func joinNames(_ names: [String]) -> String {
        guard names.count > 2, let last = names.last else { return names.joined(separator: " and ") }
        return names.dropLast().joined(separator: ", ") + " and " + last
    }

    /// When the next check is due: 30 seconds after the last one, 5 seconds past zero when this screen
    /// counted down to it, else 90 seconds past zero so the server's check goes first.
    static func due(at: Date, run: Run?, watched: Bool) -> Date {
        if let next = run?.nextAt { return next }
        return at.addingTimeInterval(watched ? firstCheck : serverFirst)
    }

    /// The line under the school names, as Decisions.jsx words it.
    static func status(group: Group, now: Date, run: Run?, watched: Bool, when: String) -> String {
        let left = group.at.timeIntervalSince(now)
        if left > 0 {
            return group.checkable
                ? "Out at \(when). Forge checks \(group.apps.count > 1 ? "these portals" : "the portal") the moment it ends."
                : "Out at \(when). Save a portal login to have Forge check it then."
        }
        guard group.checkable else { return "Out now. Open the portal to see it." }
        let again = run?.nextAt.map { "Checking again in \(shortWait($0.timeIntervalSince(now)))." } ?? ""
        guard let run else { return watched ? "Checking the portals…" : "Out now. Forge is about to check." }
        if run.checking { return run.tries > 1 ? "Checking again…" : "Checking the portals…" }
        if !run.error.isEmpty { return "\(run.error) \(again)" }
        if !run.failed.isEmpty { return "Couldn't read \(joinNames(run.failed)). \(again)" }
        return "Nothing posted yet. \(again)"
    }

    /// Schools whose check didn't read the portal: no snapshot, a failed one, or a failure newer than it.
    static func failedNames(_ checked: [TrackedApplication]) -> [String] {
        checked.filter { app in
            guard let portal = app.portal, portal.ok else { return true }
            return (app.lastFailure?.at ?? 0) > portal.checkedAt
        }.map(\.name)
    }

    private static func wholeSeconds(_ seconds: TimeInterval) -> Int { Int(max(0, seconds.rounded(.up))) }
    private static func pad(_ n: Int) -> String { n < 10 ? "0\(n)" : "\(n)" }
}
