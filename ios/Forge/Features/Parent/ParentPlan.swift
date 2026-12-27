import Foundation

/// What the parent dashboard shows across its tabs, ported from `parentPlan` in public/hub/ParentTabs.jsx: what
/// needs attention, decisions posted and opened, schools still waiting, and every upcoming date.
struct ParentPlan: Sendable {
    /// One "Needs attention" row. `tab` is where tapping it goes.
    struct Attention: Hashable, Sendable {
        var app: TrackedApplication?
        var title: String
        var detail: String
        var tab: ParentTab
        var date: String?
        var followUp = false

        /// The row's button word on the web.
        var actionLabel: String { tab == .portals ? "Checklist" : followUp ? "Follow-ups" : "Progress" }
    }

    var submitted: Int
    var posted: [TrackedApplication]
    var opened: [TrackedApplication]
    var waiting: [TrackedApplication]
    var attention: [Attention]
    var dates: [ParentTabsLogic.DateRow]

    private static let closedScholarship: Set<ScholarshipStatus> = [.submitted, .won, .lost, .skipped]

    init(_ d: ParentDashboardData, today: String = ForgeDates.today()) {
        let apps = d.progress.apps
        var dates = d.criticalDates.map { ParentTabsLogic.DateRow(date: $0.date, title: $0.label, detail: $0.detail) }
        var attention: [Attention] = []

        for app in apps {
            if app.stage == .working, app.submittedAt.isEmpty, !app.deadline.isEmpty {
                if app.deadline < today {
                    attention.append(Attention(app: app, title: "Application deadline passed", detail: ForgeDates.short(app.deadline), tab: .progress, date: app.deadline))
                } else {
                    let title = [app.round.rawValue, "Application deadline"].filter { !$0.isEmpty }.joined(separator: " · ")
                    dates.append(.init(date: app.deadline, title: title, detail: app.name))
                }
            }
            if ParentTabsLogic.isAwaitingDecision(app), let when = app.expectedDecision, !when.date.isEmpty {
                dates.append(Self.releaseRow(app, when: when, extra: d.extras[app.id]))
            }
            if ParentTabsLogic.isActive(app), !app.missing.isEmpty {
                attention.append(Attention(app: app, title: app.missing.joined(separator: ", "), detail: "Missing from portal", tab: .portals))
            }
            for f in app.followUps where !f.done {
                let due = f.due.isEmpty ? nil : f.due
                attention.append(Attention(app: app, title: f.text, detail: due.map { "Due " + ForgeDates.short($0) } ?? "Follow-up", tab: .progress, date: due, followUp: true))
                if let due { dates.append(.init(date: due, title: f.text, detail: app.name)) }
            }
        }
        for flag in d.progress.flags {
            attention.append(Attention(title: flag.text, detail: flag.scope.isEmpty ? "Flagged" : flag.scope, tab: .progress))
        }
        for s in d.scholarships ?? [] {
            if let deadline = s.deadline, !deadline.isEmpty, !Self.closedScholarship.contains(s.status) {
                dates.append(.init(date: deadline, title: s.name, detail: "Scholarship deadline"))
            }
        }
        for r in d.recommendations ?? [] {
            if let deadline = r.deadline, !deadline.isEmpty, r.status != .submitted {
                dates.append(.init(date: deadline, title: "Recommendation due", detail: r.name))
            }
        }
        for school in d.aidBySchool ?? [] where !school.ignoreAid {
            for x in school.deadlines where x.kind == "aid" {
                dates.append(.init(date: x.date, title: x.plan, detail: school.name))
            }
        }

        func priority(_ row: Attention) -> Int {
            if let date = row.date, date <= today { return 0 }
            if row.tab == .portals { return 1 }
            return row.date == nil ? 2 : 3
        }
        submitted = apps.filter { $0.stage != .working && $0.stage != .closed }.count
        posted = apps.filter { $0.decision.state == .hidden }
        opened = apps.filter { ParentTabsLogic.outcome($0) != nil }
        waiting = Self.stableSorted(apps.filter(ParentTabsLogic.isAwaitingDecision)) {
            ($0.expectedDecision?.date).parentNonEmpty("9999") < ($1.expectedDecision?.date).parentNonEmpty("9999")
        }
        self.attention = Self.stableSorted(attention) { a, b in
            priority(a) != priority(b) ? priority(a) < priority(b) : (a.date ?? "") < (b.date ?? "")
        }
        self.dates = Self.stableSorted(dates.filter { $0.date >= today }) { $0.date < $1.date }
    }

    /// "Decision release · estimated · 3:00 PM PST" on the day it lands where the parent is.
    private static func releaseRow(_ app: TrackedApplication, when: KeyDate, extra: ParentAppExtra?) -> ParentTabsLogic.DateRow {
        let instant = instant(extra?.decisionAt)
        let title = app.status == .deferred ? "Regular Decision" : "Decision release"
        let estimated = when.estimated || extra?.decisionProjected == true ? "estimated" : ""
        let time = instant?.formatted(.dateTime.hour().minute().timeZone(.specificName(.short))) ?? ""
        let date = instant.map(ForgeDates.iso) ?? when.date
        return .init(date: date, title: [title, estimated, time].filter { !$0.isEmpty }.joined(separator: " · "), detail: app.name)
    }

    static func instant(_ iso: String?) -> Date? {
        guard let iso, !iso.isEmpty else { return nil }
        return try? Date(iso, strategy: .iso8601)
    }

    /// Swift's sort isn't stable; the web's is, and equal rows keep the order they were added in.
    private static func stableSorted<T>(_ items: [T], by less: (T, T) -> Bool) -> [T] {
        items.enumerated().sorted { a, b in
            if less(a.element, b.element) { return true }
            if less(b.element, a.element) { return false }
            return a.offset < b.offset
        }.map(\.element)
    }
}

fileprivate extension Optional where Wrapped == String {
    func parentNonEmpty(_ fallback: String) -> String {
        guard let self, !self.isEmpty else { return fallback }
        return self
    }
}
