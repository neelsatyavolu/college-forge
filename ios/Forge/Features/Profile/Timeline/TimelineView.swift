import SwiftUI

/// Push onto the Profile stack to show the Timeline, optionally on one tab.
struct TimelineRoute: Hashable, Sendable {
    var tab: TimelineTab = .week
}

enum TimelineTab: String, Hashable, Sendable, CaseIterable {
    case week, dates, writing, calendar, rounds, aid
}

/// Everything the Timeline's tabs draw, worked out once per change.
struct TimelineContent {
    let today: String
    let extras: TimelineExtras
    let dates: TimelineDateList
    let plan: WritingPlan

    init(workspace: Workspace, apps: [TrackedApplication], extras: TimelineExtras, today: String = ForgeDates.today()) {
        self.today = today
        self.extras = extras
        dates = TimelinePlan.build(workspace: workspace, apps: apps, extras: extras, today: today)
        plan = WritingSchedule.build(.init(workspace: workspace, status: extras.essayStatus), apps: apps, today: today)
    }

    var upcomingAid: [TimelineEvent] { dates.aid.filter { $0.date >= today } }
    var showsAid: Bool { extras.needAid || (extras.wantsMerit && !upcomingAid.isEmpty) }
    var upcomingDateCount: Int { dates.months.reduce(0) { $0 + $1.events.filter { !$0.past && $0.kind != .otherRound }.count } }
    var hasDates: Bool { dates.months.contains { !$0.events.isEmpty } }

    /// The tabs to show, with their counts: Pick a round only while a school needs one, Financial aid (or
    /// Scholarships) only when the student wants those dates.
    var tabs: [(tab: TimelineTab, label: String, count: Int?)] {
        var out: [(TimelineTab, String, Int?)] = [
            (.week, "This week", nil),
            (.dates, "Dates", upcomingDateCount),
            (.writing, "Writing plan", plan.groups.isEmpty ? nil : plan.groups.count),
            (.calendar, "Calendar", nil),
        ]
        if !dates.needsRound.isEmpty { out.append((.rounds, "Pick a round", dates.needsRound.count)) }
        if showsAid { out.append((.aid, extras.needAid ? "Financial aid" : "Scholarships", upcomingAid.count)) }
        return out
    }
}

/// The Timeline: this week's writing, every date through decision day, the writing plan, a calendar, schools
/// still waiting on a round, and aid dates. Mirrors public/hub/Timeline.jsx.
struct TimelineView: View {
    @Environment(WorkspaceStore.self) private var store
    @State private var model: TimelineExtrasModel
    @State private var tab: TimelineTab

    /// `extras` shows the Timeline straight away, before the server's copy arrives (previews).
    init(route: TimelineRoute = TimelineRoute(), extras: TimelineExtras? = nil) {
        _tab = State(initialValue: route.tab)
        _model = State(initialValue: TimelineExtrasModel(extras: extras))
    }

    var body: some View {
        Group {
            if let extras = model.extras {
                loaded(TimelineContent(workspace: store.workspace, apps: store.applications, extras: extras))
            } else if let error = model.error {
                ErrorStateView(error: error) { await model.load(api: store.api) }
            } else {
                LoadingView(label: "Building your timeline…")
            }
        }
        .navigationTitle("Timeline")
        .navigationBarTitleDisplayMode(.inline)
        .forgeScreenBackground()
        .task(id: "\(store.workspace.revision)-\(store.tracker.revision)") { await model.load(api: store.api) }
    }

    private func loaded(_ content: TimelineContent) -> some View {
        let tabs = content.tabs
        let current = tabs.contains { $0.tab == tab } ? tab : .week
        return List {
            Section {
                TimelineTabBar(tabs: tabs, current: current) { tab = $0 }
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
            }
            .listSectionSpacing(Theme.Spacing.xs)
            if let error = model.error {
                ErrorBanner(message: error.message, retry: { Task { await model.load(api: store.api) } }, dismiss: { model.error = nil })
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
            }
            if content.extras.hasEstimates {
                Section {
                    Label {
                        Text("**Estimated dates.** Schools haven't published deadlines for your application year yet, so these are this year's dates moved a year ahead (marked \"est.\"). Forge updates them when schools post new ones.")
                            .font(.forgeSans(.footnote))
                    } icon: {
                        Image(systemName: "calendar.badge.clock").foregroundStyle(Theme.amber)
                    }
                }
            }
            panel(current, content)
        }
        .listStyle(.insetGrouped)
        .refreshable {
            await store.refresh()
            await model.load(api: store.api)
        }
    }

    @ViewBuilder
    private func panel(_ current: TimelineTab, _ content: TimelineContent) -> some View {
        switch current {
        case .week: TimelineWeekPanel(content: content) { tab = $0 }
        case .dates: TimelineDatesPanel(content: content)
        case .writing: TimelineWritingPanel(content: content)
        case .calendar: TimelineCalendarPanel(content: content)
        case .rounds: TimelineRoundsPanel(rows: content.dates.needsRound)
        case .aid: TimelineAidPanel(content: content)
        }
    }
}

/// The scrolling row of tab chips at the top of the list.
private struct TimelineTabBar: View {
    let tabs: [(tab: TimelineTab, label: String, count: Int?)]
    let current: TimelineTab
    let select: (TimelineTab) -> Void

    var body: some View {
        ScrollViewReader { proxy in
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Theme.Spacing.xs) {
                ForEach(tabs, id: \.tab) { item in
                    let selected = item.tab == current
                    Button {
                        Haptics.selection()
                        select(item.tab)
                    } label: {
                        HStack(spacing: 6) {
                            Text(item.label)
                            if let count = item.count {
                                Text("\(count)").font(.forgeNumber(.caption)).foregroundStyle(selected ? Theme.canvas.opacity(0.8) : Theme.muted)
                            }
                        }
                        .font(.forgeSans(.subheadline).weight(.semibold))
                        .padding(.horizontal, Theme.Spacing.sm)
                        .padding(.vertical, Theme.Spacing.xs)
                        .foregroundStyle(selected ? Theme.canvas : Theme.ink)
                        .background(selected ? Theme.ink : Theme.fill, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                    .id(item.tab)
                }
            }
            .padding(.horizontal, Theme.Spacing.md)
            .padding(.vertical, Theme.Spacing.xxs)
        }
        // Keep the chosen tab in view (a deep link can open a tab off the right edge).
        .onAppear { proxy.scrollTo(current, anchor: .center) }
        .onChange(of: current) { _, tab in withAnimation { proxy.scrollTo(tab, anchor: .center) } }
        }
    }
}

/// Opens what a Timeline row points at: an essay on the Essays tab, or an application.
@MainActor
struct TimelineLinks {
    let router: Router

    func openEssay(_ id: String) {
        router.selectedTab = .essays
        var path = NavigationPath()
        path.append(EssayRoute(id: id))
        router.essaysPath = path
    }

    func openApplication(_ id: String) { router.openApplication(id: id) }
}

#Preview {
    NavigationStack { TimelineView(extras: TimelineExtras()) }.previewEnvironment()
}
