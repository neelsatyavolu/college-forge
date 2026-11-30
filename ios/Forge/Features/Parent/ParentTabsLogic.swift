import Foundation

/// The parent view's own fields on each application (lib/parent-view.ts parentTracker) that `TrackedApplication`
/// doesn't carry: the chance estimate (reasons only at Full) and whether Forge reads the portal. Never a login.
struct ParentAppExtra: Hashable, Sendable {
    var odds: AdmissionOdds?
    var portalLinked = false
}

/// `progress` decoded a second time for those fields, keyed by application id.
struct ParentProgressExtras: Decodable, Sendable {
    private struct Row: Decodable {
        var id: String
        var extra: ParentAppExtra

        private enum CodingKeys: String, CodingKey { case id, odds, portalLinked }

        init(from decoder: any Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            id = c.string(.id)
            extra = ParentAppExtra(odds: c.optional(AdmissionOdds.self, .odds), portalLinked: c.bool(.portalLinked))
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

/// The dashboard's tabs, as on the web (public/hub/ParentTabs.jsx). List & aid comes with Standard, Profile &
/// essays with Full.
enum ParentTab: String, CaseIterable, Identifiable, Sendable {
    case progress, portals, decisions, dates, more, profile

    var id: String { rawValue }

    var label: String {
        switch self {
        case .progress: "Progress"
        case .portals: "Portals"
        case .decisions: "Decisions"
        case .dates: "Dates"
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
    private static let decided: Set<AppStatus> = [.admitted, .committed, .denied, .waitlisted, .deferred, .withdrawn]

    static func outcome(_ app: TrackedApplication) -> ParentOutcome? {
        // A status the student recorded is already on Progress; only the portal's own words wait for them.
        if decided.contains(app.status) { return ParentOutcome(label: app.status.label, status: app.status) }
        if app.decision.state == .hidden { return nil }
        if let result = app.decision.result { return ParentOutcome(label: result.label, status: result) }
        // Opened before Forge could read the outcome.
        if app.decision.state == .revealed { return ParentOutcome(label: "Decision opened", status: .complete) }
        return nil
    }

    private static func isActive(_ app: TrackedApplication) -> Bool { app.stage == .working || app.stage == .waiting }

    static func missingCount(_ apps: [TrackedApplication]) -> Int {
        apps.filter(isActive).reduce(0) { $0 + $1.missing.count }
    }

    static func tabs(for data: ParentDashboardData) -> [(tab: ParentTab, count: Int?)] {
        let apps = data.progress.apps
        var out: [(tab: ParentTab, count: Int?)] = [
            (.progress, apps.count),
            (.portals, missingCount(apps)),
            (.decisions, apps.filter { outcome($0) != nil }.count),
            (.dates, nil),
        ]
        if data.colleges != nil { out.append((.more, nil)) }
        if data.profile != nil || data.essays != nil { out.append((.profile, nil)) }
        return out.map { ($0.tab, $0.count == 0 ? nil : $0.count) }
    }

    // MARK: Summary strip

    struct Summary: Equatable, Sendable {
        var submitted: Int
        var total: Int
        var missing: Int
        var decided: Int
        var nextDeadline: String?
        var nextName: String?
    }

    static func summary(_ apps: [TrackedApplication], today: String = ForgeDates.today()) -> Summary {
        let next = apps
            .filter { $0.stage == .working && $0.submittedAt.isEmpty && !$0.deadline.isEmpty && $0.deadline >= today }
            .min { $0.deadline < $1.deadline }
        return Summary(
            submitted: apps.filter { $0.stage != .working }.count,
            total: apps.count,
            missing: missingCount(apps),
            decided: apps.filter { outcome($0) != nil }.count,
            nextDeadline: next?.deadline,
            nextName: next?.name
        )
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

    /// Opened or recorded decisions; posted but not opened (never what they say); still waiting by expected date.
    static func decisions(_ apps: [TrackedApplication]) -> (decided: [TrackedApplication], posted: [TrackedApplication], waiting: [TrackedApplication]) {
        let decided = apps.filter { outcome($0) != nil }
        let posted = apps.filter { $0.decision.state == .hidden && outcome($0) == nil }
        let postedIDs = Set(posted.map(\.id))
        let waiting = apps
            .filter { outcome($0) == nil && !postedIDs.contains($0.id) && isActive($0) }
            .sorted { ($0.decisionDate?.date).nonEmpty("9999") < ($1.decisionDate?.date).nonEmpty("9999") }
        return (decided, posted, waiting)
    }

    static func decisionWhen(_ app: TrackedApplication) -> String {
        guard let d = app.decisionDate, !d.date.isEmpty else { return "" }
        return ForgeDates.short(d.date) + (d.estimated ? " (est.)" : "")
    }

    // MARK: Dates

    struct DateRow: Hashable, Sendable {
        var date: String
        var title: String
        var detail: String
    }

    /// Deadlines still to meet plus expected decision dates, soonest first; past ones drop off.
    static func dates(_ data: ParentDashboardData, today: String = ForgeDates.today()) -> [DateRow] {
        let deadlines = data.deadlines.map { DateRow(date: $0.date, title: $0.title, detail: $0.detail) }
        let decisions = data.progress.apps.compactMap { app -> DateRow? in
            guard outcome(app) == nil, let d = app.decisionDate, !d.date.isEmpty else { return nil }
            return DateRow(date: d.date, title: "\(app.name) decision\(d.estimated ? " (estimated from past years)" : "")", detail: "")
        }
        return (deadlines + decisions).filter { $0.date >= today }.sorted { $0.date < $1.date }
    }
}

private extension Optional where Wrapped == String {
    func nonEmpty(_ fallback: String) -> String {
        guard let self, !self.isEmpty else { return fallback }
        return self
    }
}
