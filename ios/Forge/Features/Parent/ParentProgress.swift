import Foundation

/// The views of a follower's Progress tab (the tabs of public/hub/ProgressView.jsx).
enum ParentProgressTab: String, Hashable, Identifiable, Sendable {
    case overview, decisions, early, rolling, rd, uc, followUps, other

    var id: String { rawValue }

    /// Which round group an application belongs to. UC campuses share one, whatever their round.
    static func group(of app: TrackedApplication) -> ParentProgressTab {
        let name = app.name.lowercased()
        if name.hasPrefix("university of california") || name.hasPrefix("uc ") { return .uc }
        switch app.round {
        case .ed, .ea, .rea: return .early
        case .rd, .ed2: return .rd
        case .rolling: return .rolling
        default: return .other
        }
    }
}

/// A read-only Progress page: the same numbers and groups the student sees, split the way the web splits them.
struct ParentProgress: Sendable {
    struct Tab: Hashable, Identifiable, Sendable {
        let tab: ParentProgressTab
        let label: String
        let count: Int
        var id: String { tab.rawValue }
    }

    let summary: ProgressSummary
    let tabs: [Tab]
    let decided: [TrackedApplication]
    private let apps: [TrackedApplication]

    init(tracker: TrackerView, today: String = ForgeDates.today()) {
        let summary = ProgressSummary(tracker: tracker, today: today)
        let apps = tracker.apps
        let decided = apps.filter { $0.decision.state != .none }
        let count = { (tab: ParentProgressTab) in apps.filter { ParentProgressTab.group(of: $0) == tab }.count }
        let early = apps.filter { ParentProgressTab.group(of: $0) == .early }
        self.summary = summary
        self.apps = apps
        self.decided = decided
        tabs = [
            Tab(tab: .overview, label: "Overview", count: apps.count),
            Tab(tab: .decisions, label: "Decisions", count: decided.count),
            Tab(tab: .early, label: Self.earlyLabel(early), count: early.count),
            Tab(tab: .rolling, label: "Rolling", count: count(.rolling)),
            Tab(tab: .rd, label: "Regular decision", count: count(.rd)),
            Tab(tab: .uc, label: "UCs", count: count(.uc)),
            Tab(tab: .followUps, label: "Follow-ups", count: summary.followUps.count),
            Tab(tab: .other, label: "Other", count: count(.other)),
        ].filter { $0.tab == .overview || $0.count > 0 }
    }

    /// One round group: working first, then waiting, then decided, each by deadline.
    func apps(in tab: ParentProgressTab) -> [TrackedApplication] {
        apps.filter { ParentProgressTab.group(of: $0) == tab }.sorted(by: Self.byProgress)
    }

    func search(_ query: String) -> [TrackedApplication] {
        apps.filter { SchoolSearch.matches(name: $0.name, query: query) }.sorted(by: Self.byProgress)
    }

    /// "Nov 1" when most early applications share one deadline, otherwise "Early".
    static func earlyLabel(_ apps: [TrackedApplication]) -> String {
        let dates = apps.map(\.deadline).filter { !$0.isEmpty }
        let counts = Dictionary(dates.map { ($0, 1) }, uniquingKeysWith: +)
        guard let top = counts.max(by: { $0.value < $1.value }), Double(top.value) / Double(apps.count) >= 0.6 else { return "Early" }
        return ForgeDates.short(top.key)
    }

    private static func byProgress(_ a: TrackedApplication, _ b: TrackedApplication) -> Bool {
        let order = { (app: TrackedApplication) in AppStage.all.firstIndex(of: app.stage) ?? AppStage.all.count }
        return order(a) != order(b) ? order(a) < order(b) : ProgressSummary.byDeadline(a, b)
    }
}
