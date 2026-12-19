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
        List {
            Section { hero(plan) }

            Section {
                ParentTabBar(tabs: tabs, selection: $tab)
                    .listRowInsets(EdgeInsets(top: 0, leading: Theme.Spacing.md, bottom: 0, trailing: Theme.Spacing.md))
                    .listRowBackground(Color.clear)
            }

            switch tab {
            case .overview: ParentOverviewSections(plan: plan, total: apps.count, name: data.firstName, config: config) { tab = $0 }
            case .progress: progressSection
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
        .listStyle(.insetGrouped)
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
                .font(.forgeDisplay(.title))
                .foregroundStyle(Theme.ink)
            let meta = [data.student.name, data.student.cycle].filter { !$0.isEmpty }.joined(separator: " · ")
            if !meta.isEmpty { Text(meta).font(.forgeSans(.subheadline)).foregroundStyle(Theme.muted) }
            Eyebrow(text: "\(data.levelLabel) access")
                .padding(.top, Theme.Spacing.xxs)
            Text("\(data.firstName) shares \(data.levelSummary). Posted decisions stay private until \(data.firstName) opens them.")
                .font(.forgeSans(.subheadline))
                .foregroundStyle(Theme.body)
            if !apps.isEmpty {
                ProgressView(value: Double(plan.submitted), total: Double(apps.count))
                    .tint(Theme.accent)
                    .accessibilityLabel("Applications submitted")
                    .padding(.top, Theme.Spacing.xs)
                HStack {
                    Text("\(Text("\(plan.submitted) of \(apps.count)").bold()) submitted")
                        .font(.forgeSans(.subheadline).monospacedDigit())
                        .foregroundStyle(Theme.ink)
                    Spacer()
                    if !plan.posted.isEmpty {
                        Button("\(plan.posted.count) decision\(plan.posted.count == 1 ? "" : "s") posted") { tab = .decisions }
                            .font(.forgeSans(.subheadline).weight(.medium))
                            .buttonStyle(.borderless)
                    }
                }
            }
        }
        .padding(.vertical, Theme.Spacing.xs)
    }

    @ViewBuilder private var progressSection: some View {
        Section {
            if apps.isEmpty {
                Text("No applications yet.").foregroundStyle(Theme.muted)
            }
            ForEach(apps) { app in
                ParentApplicationRow(app: app, logo: config.resolve(app.logo), odds: data.extras[app.id]?.odds, showsReasons: data.level == "full")
            }
        }
        if !data.progress.flags.isEmpty {
            Section("Needs attention") {
                ForEach(data.progress.flags) { Label($0.text, systemImage: "flag").foregroundStyle(Theme.ink) }
            }
        }
    }
}

struct ParentEssayView: View {
    let essay: Essay
    let draft: String
    var notes: [CounselorNote] = []

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Spacing.md) {
                Text(essay.prompt).font(.forgeSans(.subheadline)).foregroundStyle(Theme.muted)
                Text(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "No draft yet." : draft)
                    .font(.forgeSans(.body))
                    .foregroundStyle(Theme.body)
                    .textSelection(.enabled)
                ForEach(notes) { note in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(note.author).font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
                        Text(note.body).font(.forgeSans(.subheadline)).foregroundStyle(Theme.body)
                    }
                    .padding(.leading, Theme.Spacing.sm)
                    .overlay(alignment: .leading) { Rectangle().fill(Theme.hairline).frame(width: 2) }
                }
            }
            .padding(Theme.Spacing.md)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .navigationTitle(essay.label)
        .navigationBarTitleDisplayMode(.inline)
        .forgeScreenBackground()
    }
}
