import SwiftUI

/// "Decisions" view: posted decisions stay covered until the student opens them.
struct DecisionsList: View {
    let picker: ApplicationsModePicker
    @Environment(WorkspaceStore.self) private var store
    @Environment(Router.self) private var router
    @Environment(\.scenePhase) private var scenePhase
    @State private var justRevealed: Set<String> = []
    @State private var celebrate = 0
    @State private var admitted: String?
    @State private var countdown = DecisionsCountdownModel()
    @State private var now = Date()

    var body: some View {
        let sections = DecisionLogic.sections(store.applications)
        let soon = DecisionCountdown.groups(sections.waiting, releases: releases, now: now)
        ForgeList {
            Section {
                if DecisionLogic.researchable(store.applications) {
                    Button { router.openChat(prompt: DecisionLogic.researchPrompt) } label: {
                        Label("Research decisions", systemImage: "sparkle.magnifyingglass")
                    }
                }
                if store.applications.contains(where: { $0.status.stage == .admitted }) {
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
                    ApplicationsSectionHeader(title: "Coming out soon", count: nil)
                }
            }
            if sections.isEmpty {
                EmptyStateView(systemImage: "envelope", title: "No decisions yet",
                               message: "Once you submit, schools you're waiting on show here with their expected dates.",
                               actionTitle: "See your applications") { picker.mode = .status }
                .forgeListControl()
            }
            if !sections.hidden.isEmpty {
                Section {
                    ForEach(sections.hidden) { DecisionRow(app: $0, justRevealed: $justRevealed, celebrate: $celebrate, admitted: $admitted) }
                } header: {
                    ApplicationsSectionHeader(title: "Ready when you are", count: sections.hidden.count, isNew: true)
                }
            }
            if !sections.known.isEmpty {
                Section {
                    ForEach(sections.known) { DecisionRow(app: $0, justRevealed: $justRevealed, celebrate: $celebrate, admitted: $admitted) }
                } header: {
                    ApplicationsSectionHeader(title: "Your decisions", count: sections.known.count)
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
                    ApplicationsSectionHeader(title: "Still waiting", count: sections.waiting.count)
                }
            }
        }
        .refreshable { await store.refreshApplications() }
        .motion(value: sections.hidden.map(\.id))
        .overlay { CelebrationBurst(trigger: celebrate) }
        .admissionReveal($admitted)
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
    @Binding var admitted: String?
    @Environment(WorkspaceStore.self) private var store

    /// Two rows: the school (opens its detail) and the decision panel, so the panel's buttons
    /// don't trigger the navigation link.
    var body: some View {
        NavigationLink(value: ApplicationRoute(id: app.id)) {
            HStack(spacing: Theme.Spacing.sm) {
                SchoolLogo(name: app.name, path: app.logo, config: store.config, size: 36, bleedsFilledTiles: true)
                Text(app.name).font(.forge(.body, weight: .medium)).foregroundStyle(Theme.ink)
            }
        }
        .listRowSeparator(.hidden, edges: .bottom)
        DecisionPanel(app: app, justRevealed: $justRevealed, celebrate: $celebrate, admitted: $admitted)
            .padding(.leading, 48)
            .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 16, trailing: 0))
            .listRowSeparator(.hidden, edges: .top)
    }
}

#Preview {
    NavigationStack { DecisionsList(picker: ApplicationsModePicker(mode: .constant(.status))) }.previewEnvironment()
}
