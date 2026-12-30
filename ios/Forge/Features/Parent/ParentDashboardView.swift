import SwiftUI

/// One student's dashboard for a parent or counselor. The server already cut it to the student's chosen level;
/// sections it left out don't show. Parents only read; counselors can also leave and delete their own notes.
struct ParentDashboardView: View {
    let studentID: String
    @Environment(WorkspaceStore.self) private var store
    @State private var data: ParentDashboardData?
    @State private var error: APIError?

    var body: some View {
        Group {
            if let data {
                ParentDashboardList(data: data, config: store.config, studentID: studentID, update: { self.data = $0 })
                    .refreshable { await load() }
            } else if let error {
                ErrorStateView(error: error) { await load() }
            } else {
                LoadingView(label: "Loading…")
            }
        }
        .task { await load() }
    }

    private func load() async {
        do {
            data = try await store.api.parentDashboard(id: studentID)
            error = nil
        } catch {
            self.error = APIError.wrap(error)
            data = nil
        }
    }
}

private struct ParentDashboardList: View {
    let data: ParentDashboardData
    let config: AppConfig
    let studentID: String
    let update: (ParentDashboardData) -> Void
    @State private var tab: ParentTab = .overview

    var body: some View {
        let plan = ParentPlan(data)
        let tabs = ParentTabsLogic.tabs(for: data, plan: plan)
        ForgeList {
            Section { hero(plan) }

            Section {
                ParentTabBar(tabs: tabs, selection: $tab)
                    .forgeListControl()
            }

            switch tab {
            case .overview: ParentOverviewSections(plan: plan, total: apps.count, name: data.firstName, config: config) { next in withMotion { tab = next } }
            case .progress: ParentProgressSections(data: data, config: config)
            case .portals: ParentPortalsSections(apps: apps, extras: data.extras, name: data.firstName, config: config)
            case .decisions: ParentDecisionsSections(plan: plan, extras: data.extras, name: data.firstName)
            case .dates: ParentDatesSection(rows: plan.dates)
            case .notes:
                if let notes = data.notes {
                    CounselorNotesSection(notes: notes, essays: ParentLevelSections.essays(data), firstName: data.firstName, studentID: studentID, update: update)
                }
            case .more: ParentListAndAidSections(data: data)
            case .profile: ParentProfileSections(data: data)
            }
        }
        .forgeScreenBackground()
        .onChange(of: tabs.map(\.tab)) { _, tabs in
            // A level lowered since: fall back to Overview rather than an empty tab.
            if !tabs.contains(tab) { tab = .overview }
        }
    }

    private var apps: [TrackedApplication] { data.progress.apps }

    private func hero(_ plan: ParentPlan) -> some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            Text("\(data.firstName)’s applications")
                .font(.forgeTitle(.title))
                .foregroundStyle(Theme.ink)
            let meta = [data.student.name, data.student.cycle].filter { !$0.isEmpty }.joined(separator: " · ")
            if !meta.isEmpty { Text(meta).font(.forge(.subheadline)).foregroundStyle(Theme.mute) }
            GroupLabel(text: "\(data.levelLabel) access")
                .padding(.top, Theme.Spacing.xxs)
            Text("\(data.firstName) shares \(data.levelSummary). Posted decisions stay private until \(data.firstName) opens them.")
                .font(.forge(.subheadline))
                .foregroundStyle(Theme.body)
            if !apps.isEmpty {
                ProgressTrack(progress: Double(plan.submitted) / Double(apps.count))
                    .accessibilityLabel("Applications submitted")
                    .padding(.top, Theme.Spacing.xs)
                HStack {
                    Text("\(Text("\(plan.submitted) of \(apps.count)").bold()) submitted")
                        .font(.forge(.subheadline).monospacedDigit())
                        .foregroundStyle(Theme.ink)
                    Spacer()
                    if !plan.posted.isEmpty {
                        Button("\(plan.posted.count) decision\(plan.posted.count == 1 ? "" : "s") posted") { withMotion { tab = .decisions } }
                            .font(.forge(.subheadline, weight: .medium))
                            .buttonStyle(.forgeLink)
                    }
                }
            }
        }
        .padding(.vertical, Theme.Spacing.xs)
    }
}

struct ParentEssayView: View {
    let essay: Essay
    let draft: String
    var notes: [CounselorNote] = []

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Spacing.md) {
                Text(essay.prompt).font(.forge(.subheadline)).foregroundStyle(Theme.mute)
                Text(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "No draft yet." : draft)
                    .font(.forge(.body))
                    .foregroundStyle(Theme.body)
                    .textSelection(.enabled)
                ForEach(notes) { note in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(note.author).font(.forge(.caption)).foregroundStyle(Theme.mute)
                        Text(note.body).font(.forge(.subheadline)).foregroundStyle(Theme.body)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .forgeCard(padding: Theme.Spacing.sm)
                }
            }
            .padding(.horizontal, Theme.Spacing.gutter)
            .padding(.vertical, Theme.Spacing.md)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .forgeBar(essay.label)
        .navigationBarTitleDisplayMode(.inline)
        .forgeScreenBackground()
    }
}
