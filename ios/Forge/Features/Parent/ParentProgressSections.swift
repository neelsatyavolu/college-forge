import SwiftUI

/// The follower's Progress tab: the student's Progress page, read-only (public/hub/ProgressView.jsx).
struct ParentProgressSections: View {
    let data: ParentDashboardData
    let config: AppConfig
    @State private var tab = ParentProgressTab.overview
    @State private var query = ""
    @State private var showsWaiting = false

    private var searching: Bool { !query.trimmingCharacters(in: .whitespaces).isEmpty }

    var body: some View {
        let progress = ParentProgress(tracker: data.progress)
        let current = progress.tabs.contains { $0.tab == tab } ? tab : .overview
        if data.progress.apps.isEmpty {
            Section { Text("No applications yet.").foregroundStyle(Theme.mute) }
            flags
        } else {
            Section {
                if progress.tabs.count > 1 {
                    Picker("Show", selection: Binding(get: { current }, set: { tab = $0; query = "" })) {
                        ForEach(progress.tabs) { Text("\($0.label) (\($0.count))").tag($0.tab) }
                    }
                    .pickerStyle(.menu)
                }
                ForgeSearchField(text: $query, prompt: "Find a school")
                    .listRowSeparator(.hidden)
            } footer: { SectionNote {
                if !searching, current == .overview {
                    Text(progress.summary.headline(flags: data.progress.flags.count)).monospacedDigit()
                }
            } }
            if searching {
                let found = progress.search(query)
                Section {
                    if found.isEmpty { Text("No school matches “\(query.trimmingCharacters(in: .whitespaces))”.").foregroundStyle(Theme.mute) }
                    rows(found)
                }
            } else {
                switch current {
                case .overview: overview(progress.summary)
                case .decisions: Section { ForEach(progress.decided) { decisionRow($0) } }
                case .followUps: Section { ForEach(progress.summary.followUps) { followUpRow($0) } }
                default: Section { rows(progress.apps(in: current)) }
                }
            }
        }
    }

    @ViewBuilder private var flags: some View {
        if !data.progress.flags.isEmpty {
            Section(header: SectionTitle("Flags")) {
                ForEach(data.progress.flags) { flag in
                    Label {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(flag.text).foregroundStyle(Theme.ink)
                            if !flag.scope.isEmpty { Text(flag.scope).font(.forge(.footnote)).foregroundStyle(Theme.mute) }
                        }
                    } icon: {
                        Image(systemName: "flag.fill").foregroundStyle(Theme.warn)
                    }
                }
            }
        }
    }

    @ViewBuilder private func overview(_ summary: ProgressSummary) -> some View {
        flags
        if !summary.attention.isEmpty {
            Section(header: SectionTitle("Needs attention · \(summary.attention.count)")) { rows(summary.attention) }
        }
        Section(header: SectionTitle(summary.nextUp.isEmpty ? "Next up" : "Next up · \(summary.nextUp.count)")) {
            if summary.nextUp.isEmpty {
                Text("Every application is in. Decisions and follow-ups show up here as they come.").foregroundStyle(Theme.mute)
            }
            rows(summary.nextUp)
        }
        if !summary.waiting.isEmpty {
            Section {
                DisclosureGroup(isExpanded: $showsWaiting) {
                    rows(summary.waiting)
                } label: {
                    Text("Waiting to hear · \(summary.waiting.count)").foregroundStyle(Theme.ink)
                }
            }
        }
    }

    private func rows(_ apps: [TrackedApplication]) -> some View {
        ForEach(apps) { app in
            ParentApplicationRow(app: app, logo: config.resolve(app.logo), odds: data.extras[app.id]?.odds, showsReasons: data.level == "full")
        }
    }

    private func decisionRow(_ app: TrackedApplication) -> some View {
        let hidden = app.decision.state == .hidden
        let outcome = ParentTabsLogic.outcome(app)
        let detail = hidden ? "Posted, not opened yet" : app.decision.portalText.isEmpty ? "" : "Portal: \(app.decision.portalText)"
        return HStack(alignment: .top, spacing: Theme.Spacing.sm) {
            SchoolLogo(name: app.name, url: config.resolve(app.logo), size: 36)
            VStack(alignment: .leading, spacing: 2) {
                Text(app.name).font(.forge(.body, weight: .medium)).foregroundStyle(Theme.ink)
                let line = [app.round.short, detail].filter { !$0.isEmpty }.joined(separator: " · ")
                if !line.isEmpty { Text(line).font(.forge(.subheadline)).foregroundStyle(Theme.mute) }
                if !hidden, !app.decisionNote.isEmpty { Text(app.decisionNote).font(.forge(.subheadline)).foregroundStyle(Theme.body) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if !hidden, let outcome {
                Badge(text: outcome.label, tone: outcome.status.tone)
            } else {
                Badge(text: "Posted", tone: Theme.warn)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func followUpRow(_ item: ProgressFollowUp) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.sm) {
            VStack(alignment: .leading, spacing: 2) {
                Text(item.followUp.text).foregroundStyle(Theme.ink)
                Text(item.appName).font(.forge(.footnote)).foregroundStyle(Theme.mute)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text(item.followUp.due.isEmpty ? "No date" : ForgeDates.short(item.followUp.due))
                .font(.forge(.footnote, weight: .medium)).monospacedDigit().foregroundStyle(Theme.mute)
        }
        .accessibilityElement(children: .combine)
    }
}
