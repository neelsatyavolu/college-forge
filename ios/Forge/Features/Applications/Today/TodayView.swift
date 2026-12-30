import SwiftUI

/// "Today": the hub's home. Greeting and submitted progress, today's plan, the week, and an applications
/// preview, in the order of public/hub/Today.jsx. Built on the same writing schedule and timeline as the
/// Timeline screen.
struct TodayView: View {
    @Binding var mode: ApplicationsMode
    @Environment(WorkspaceStore.self) private var store
    @Environment(Router.self) private var router
    /// Essay status, aid answers and estimated dates, which Core's workspace doesn't keep.
    @State private var model: TimelineExtrasModel

    /// `extras` shows the plan straight away, before the server's copy arrives (previews).
    init(mode: Binding<ApplicationsMode>, extras: TimelineExtras? = nil) {
        _mode = mode
        _model = State(initialValue: TimelineExtrasModel(extras: extras))
    }

    var body: some View {
        let today = ForgeDates.today()
        let plan = TodayPlan.build(workspace: store.workspace, apps: store.applications,
                                   extras: model.extras ?? TimelineExtras(), today: today)
        let links = TodayLinks(router: router, mode: $mode)
        ForgeList {
            Section {
                TodayHero(name: store.workspace.applicant.name, summary: plan.applications, open: links.open)
            }
            .forgeListControl()
            if model.extras != nil {
                if let season = SeasonLineModel(events: plan.events, apps: store.applications, today: today) {
                    Section { SeasonLine(model: season, open: links.open).forgeListControl() }
                }
                TodayPlanSection(plan: plan, today: today, open: links.open)
                    .id(store.workspace.draftStorageKey)
                TodayWeekSection(events: plan.events, today: today, open: links.open)
            } else if let error = model.error {
                Section { ErrorStateView(error: error) { await model.load(api: store.api) } }
            } else {
                Section { LoadingView(label: "Building your plan…").frame(minHeight: 120) }
            }
            TodayApplicationsSection(summary: plan.applications, open: links.open)
        }
        .refreshable {
            await store.refresh()
            await model.load(api: store.api)
        }
        .task(id: "\(store.workspace.revision)-\(store.tracker.revision)") { await model.load(api: store.api) }
    }
}

#Preview {
    NavigationStack {
        TodayView(mode: .constant(.today), extras: TimelineExtras())
    }
    .previewEnvironment()
}
