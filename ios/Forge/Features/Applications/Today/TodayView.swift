import SwiftUI

/// "Today": the hub's home. Greeting and submitted progress, today's plan, the week, and an applications
/// preview, in the order of public/hub/Today.jsx. Built on the same writing schedule and timeline as the
/// Timeline screen.
struct TodayView: View {
    let picker: ApplicationsModePicker
    @Binding var mode: ApplicationsMode
    @Environment(WorkspaceStore.self) private var store
    @Environment(Router.self) private var router
    /// Essay status, aid answers and estimated dates, which Core's workspace doesn't keep.
    @State private var model: TimelineExtrasModel

    /// `extras` shows the plan straight away, before the server's copy arrives (previews).
    init(picker: ApplicationsModePicker, mode: Binding<ApplicationsMode>, extras: TimelineExtras? = nil) {
        self.picker = picker
        _mode = mode
        _model = State(initialValue: TimelineExtrasModel(extras: extras))
    }

    var body: some View {
        let today = ForgeDates.today()
        let plan = TodayPlan.build(workspace: store.workspace, apps: store.applications,
                                   extras: model.extras ?? TimelineExtras(), today: today)
        let links = TodayLinks(router: router, mode: $mode)
        List {
            Section { picker }
            Section {
                TodayHero(name: store.workspace.applicant.name, summary: plan.applications, open: links.open)
            }
            .listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets(top: 0, leading: Theme.Spacing.xs, bottom: 0, trailing: Theme.Spacing.xs))
            if model.extras != nil {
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
        .listStyle(.insetGrouped)
        .listSectionSpacing(.compact)
        .refreshable {
            await store.refresh()
            await model.load(api: store.api)
        }
        .task(id: "\(store.workspace.revision)-\(store.tracker.revision)") { await model.load(api: store.api) }
    }
}

#Preview {
    NavigationStack {
        TodayView(picker: ApplicationsModePicker(mode: .constant(.today)), mode: .constant(.today), extras: TimelineExtras())
    }
    .previewEnvironment()
}
