import SwiftUI

/// "Decisions" view: posted decisions stay covered until the student opens them.
struct DecisionsList: View {
    let picker: ApplicationsModePicker
    @Environment(WorkspaceStore.self) private var store
    @Environment(Router.self) private var router
    @Environment(\.scenePhase) private var scenePhase
    @State private var justRevealed: Set<String> = []
    @State private var celebrate = 0
    @State private var countdown = DecisionsCountdownModel()
    @State private var now = Date()

    var body: some View {
        let sections = DecisionLogic.sections(store.applications)
        let soon = DecisionCountdown.groups(sections.waiting, releases: releases, now: now)
        List {
            Section { picker }
            if DecisionLogic.researchable(store.applications) {
                Section {
                    Button { router.openChat(prompt: DecisionLogic.researchPrompt) } label: {
                        Label("Research decisions", systemImage: "sparkle.magnifyingglass")
                    }
                }
            }
            if store.applications.contains(where: { $0.status.stage == .admitted }) {
                Section {
                    NavigationLink(value: ApplicationsDestination.decisionBoard) {
                        Label("See your offers", systemImage: "rectangle.split.2x1")
                    }
                }
            }
            if !soon.isEmpty {
                Section {
                    ForEach(soon, id: \.at) { group in
                        ReleaseCountdownRow(group: group, run: countdown.runs[group.at], watched: countdown.watched.contains(group.at))
                    }
                } header: {
                    ApplicationsSectionHeader(title: "Coming out soon", count: nil, tone: Theme.accent)
                }
            }
            if sections.isEmpty {
                ContentUnavailableView(
                    "No decisions yet",
                    systemImage: "envelope",
                    description: Text("Once you submit, schools you're waiting on show here with their expected dates.")
                )
                .listRowBackground(Color.clear)
            }
            if !sections.hidden.isEmpty {
                Section {
                    ForEach(sections.hidden) { DecisionRow(app: $0, justRevealed: $justRevealed, celebrate: $celebrate) }
                } header: {
                    ApplicationsSectionHeader(title: "Ready when you are", count: sections.hidden.count, tone: Theme.coral)
                }
            }
            if !sections.known.isEmpty {
                Section {
                    ForEach(sections.known) { DecisionRow(app: $0, justRevealed: $justRevealed, celebrate: $celebrate) }
                } header: {
                    ApplicationsSectionHeader(title: "Your decisions", count: sections.known.count, tone: nil)
                }
            }
            if !sections.waiting.isEmpty {
                Section {
                    ForEach(sections.waiting) { app in
                        NavigationLink(value: ApplicationRoute(id: app.id)) {
                            ForgeRow(title: app.name, subtitle: DecisionLogic.waitingLine(app, release: releases[app.id])) {
                                SchoolLogo(name: app.name, path: app.logo, config: store.config, size: 36)
                            }
                        }
                    }
                } header: {
                    ApplicationsSectionHeader(title: "Still waiting", count: sections.waiting.count, tone: nil)
                }
            }
        }
        .listStyle(.insetGrouped)
        .listSectionSpacing(.compact)
        .refreshable { await store.refreshApplications() }
        .animation(.smooth, value: sections.hidden.map(\.id))
        .overlay { CelebrationBurst(trigger: celebrate) }
        .task(id: scenePhase) { await runCountdown() }
    }

    /// Exact release times and projections, from each school's decision date.
    private var releases: [String: DecisionsRelease] { DecisionsRelease.releases(for: store.applications) }

    /// Ticks once a second while the screen is up and the app is active, checking portals as releases end.
    private func runCountdown() async {
        guard scenePhase == .active else { return }
        while !Task.isCancelled {
            let waiting = DecisionLogic.sections(store.applications).waiting
            let current = Date()
            let groups = DecisionCountdown.groups(waiting, releases: releases, now: current)
            // The rows tick on their own; the list only redraws when a release joins or leaves the countdown.
            if groups.map(\.at) != DecisionCountdown.groups(waiting, releases: releases, now: now).map(\.at) { now = current }
            countdown.tick(groups, now: current, store: store)
            try? await Task.sleep(for: .seconds(groups.isEmpty ? 30 : 1))
        }
    }
}

private struct DecisionRow: View {
    let app: TrackedApplication
    @Binding var justRevealed: Set<String>
    @Binding var celebrate: Int
    @Environment(WorkspaceStore.self) private var store

    /// Two rows: the school (opens its detail) and the decision panel, so the panel's buttons
    /// don't trigger the navigation link.
    var body: some View {
        NavigationLink(value: ApplicationRoute(id: app.id)) {
            HStack(spacing: Theme.Spacing.sm) {
                SchoolLogo(name: app.name, path: app.logo, config: store.config, size: 36, bleedsFilledTiles: true)
                Text(app.name).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
            }
        }
        DecisionPanel(app: app, justRevealed: $justRevealed, celebrate: $celebrate)
            .padding(.vertical, Theme.Spacing.xxs)
    }
}

#Preview {
    NavigationStack { DecisionsList(picker: ApplicationsModePicker(mode: .constant(.status))) }.previewEnvironment()
}
