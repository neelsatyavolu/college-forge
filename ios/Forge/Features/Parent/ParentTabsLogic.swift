import Foundation

/// The parent view's own fields on each application (lib/parent-view.ts parentTracker) that `TrackedApplication`
/// doesn't carry: the chance estimate (reasons only at Full) and whether Forge reads the portal. Never a login.
struct ParentAppExtra: Hashable, Sendable {
    var odds: AdmissionOdds?
    var portalLinked = false
    /// The decision release instant (ISO 8601) when its time is known, and whether research projected the date.
    var decisionAt: String?
    var decisionProjected = false
}

/// `progress` decoded a second time for those fields, keyed by application id.
struct ParentProgressExtras: Decodable, Sendable {
    private struct Row: Decodable {
        var id: String
        var extra: ParentAppExtra

        private struct Release: Decodable {
            var at: String?
            var projected: Bool

            private enum CodingKeys: String, CodingKey { case at, projected }

            init(from decoder: any Decoder) throws {
                let c = try decoder.container(keyedBy: CodingKeys.self)
                at = c.optionalString(.at)
                projected = c.bool(.projected)
            }
        }

        private enum CodingKeys: String, CodingKey { case id, odds, portalLinked, decisionDate }

        init(from decoder: any Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            id = c.string(.id)
            let release = c.optional(Release.self, .decisionDate)
            extra = ParentAppExtra(
                odds: c.optional(AdmissionOdds.self, .odds),
                portalLinked: c.bool(.portalLinked),
                decisionAt: release?.at,
                decisionProjected: release?.projected ?? false
            )
        }
    }

    var byID: [String: ParentAppExtra] = [:]

    private enum CodingKeys: String, CodingKey { case apps }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let rows: [Row] = c.array(.apps)
        byID = Dictionary(rows.map { ($0.id, $0.extra) }, uniquingKeysWith: { first, _ in first })
    }
}

/// The dashboard's tabs, as on the web (public/hub/ParentDashboard.jsx). Notes is for counselors, List & aid
/// comes with Standard, Profile & essays with Full.
enum ParentTab: String, CaseIterable, Identifiable, Sendable {
    case overview, progress, portals, decisions, dates, notes, more, profile

    var id: String { rawValue }

    var label: String {
        switch self {
        case .overview: "Overview"
        case .progress: "Progress"
        case .portals: "Portals"
        case .decisions: "Decisions"
        case .dates: "Dates"
        case .notes: "Notes"
        case .more: "List & aid"
        case .profile: "Profile & essays"
        }
    }
}

/// What a decision says once the student opened or recorded it. Never anything for a decision still hidden.
struct ParentOutcome: Hashable, Sendable {
    var label: String
    /// The status whose tone the badge uses.
    var status: AppStatus
}

/// Pure logic behind the tabs, ported from public/hub/ParentTabs.jsx.
enum ParentTabsLogic {
    private static let decided: Set<AppStatus> = [.admitted, .committed, .denied, .deferred, .waitlisted]

    /// `ptOutcome`: nothing while a decision is posted but not opened, or when there is none.
    static func outcome(_ app: TrackedApplication) -> ParentOutcome? {
        if app.decision.state == .hidden || app.decision.state == .none { return nil }
        if decided.contains(app.status) { return ParentOutcome(label: app.status.label, status: app.status) }
        if let result = app.decision.result { return ParentOutcome(label: result.label, status: result) }
        // Opened before Forge could read the outcome.
        return ParentOutcome(label: "Decision opened", status: .complete)
    }

    static func isActive(_ app: TrackedApplication) -> Bool { app.stage == .working || app.stage == .waiting }

    /// `awaitingDecision`: sent, not decided, and no posted decision waiting to be opened.
    static func isAwaitingDecision(_ app: TrackedApplication) -> Bool {
        app.decision.state != .hidden && app.stage == .waiting && (app.decision.state == .none || app.status == .deferred)
    }

    static func tabs(for data: ParentDashboardData, plan: ParentPlan) -> [(tab: ParentTab, count: Int?)] {
        var out: [(tab: ParentTab, count: Int?)] = [
            (.overview, nil),
            (.progress, data.progress.apps.count),
            (.portals, nil),
            (.decisions, plan.opened.count + plan.posted.count),
            (.dates, nil),
        ]
        if let notes = data.notes, data.role == .counselor { out.append((.notes, notes.count)) }
        if data.colleges != nil { out.append((.more, nil)) }
        if data.profile != nil || data.essays != nil { out.append((.profile, nil)) }
        return out.map { ($0.tab, $0.count == 0 ? nil : $0.count) }
    }

    // MARK: Portals

    /// Linked portals with what's still missing first, then waiting, then decided; and the schools with none.
    static func portals(_ apps: [TrackedApplication], extras: [String: ParentAppExtra]) -> (linked: [TrackedApplication], unlinked: [TrackedApplication]) {
        func rank(_ a: TrackedApplication) -> Int { !a.missing.isEmpty ? 0 : outcome(a) != nil ? 2 : 1 }
        let linked = apps.filter { extras[$0.id]?.portalLinked == true }.sorted { x, y in
            if rank(x) != rank(y) { return rank(x) < rank(y) }
            if x.missing.count != y.missing.count { return x.missing.count > y.missing.count }
            return x.name.localizedCompare(y.name) == .orderedAscending
        }
        return (linked, apps.filter { extras[$0.id]?.portalLinked != true })
    }

    // MARK: Decisions

    /// "Mar 20", "Mar 20, 3:00 PM PST" when the release time is known, plus " (est.)" for an estimate.
    static func decisionWhen(_ app: TrackedApplication, extra: ParentAppExtra?) -> String {
        guard let d = app.expectedDecision, !d.date.isEmpty else { return "" }
        let when: String
        if let instant = ParentPlan.instant(extra?.decisionAt) {
            when = instant.formatted(.dateTime.month(.abbreviated).day().hour().minute().timeZone(.specificName(.short)))
        } else {
            when = ForgeDates.short(d.date)
        }
        return when + (d.estimated || extra?.decisionProjected == true ? " (est.)" : "")
    }

    // MARK: Dates

    struct DateRow: Hashable, Sendable {
        var date: String
        var title: String
        var detail: String
    }
}
