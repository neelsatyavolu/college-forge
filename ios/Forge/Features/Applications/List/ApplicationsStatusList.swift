import SwiftUI

/// "Status" view: schools that need attention first, then one section per stage.
/// "Find a school" narrows every section to the schools whose name or initials match.
struct ApplicationsStatusList: View {
    @Binding var sheet: ApplicationsSheet?
    @Environment(WorkspaceStore.self) private var store
    @State private var query = ""

    private var searching: Bool { !query.trimmingCharacters(in: .whitespaces).isEmpty }

    var body: some View {
        let shown = store.applications.filter { SchoolSearch.matches(name: $0.name, query: query) }
        let groups = ApplicationsOrdering.byStatus(shown)
        ForgeList {
            Section {
                ForgeSearchField(text: $query, prompt: "Find a school").forgeListControl()
            }
            if let error = store.refreshError {
                ErrorBanner(message: error.message, retry: { Task { await store.refresh() } }, dismiss: { store.refreshError = nil })
                    .forgeListControl()
            }
            if searching {
                if groups.isEmpty {
                    StateLayout.search(query.trimmingCharacters(in: .whitespaces))
                        .forgeListControl()
                }
            } else {
                Section { ApplicationsSummary(apps: store.applications) }
                    .forgeListControl()
            }
            ForEach(groups) { group in
                Section {
                    ForEach(group.apps) { app in
                        ApplicationListRow(app: app, expanded: group.isAttention)
                    }
                } header: {
                    ApplicationsSectionHeader(title: group.title, count: group.apps.count)
                }
            }
            if !searching { moreSection }
        }
        .refreshable { await store.refresh() }
        .motion(value: groups.map(\.id))
    }

    private var moreSection: some View {
        Section {
            NavigationLink(value: ApplicationsDestination.lettersAid) {
                Label("Letters & financial aid", systemImage: "envelope.open")
            }
            Button { sheet = .importCollegeApps } label: {
                Label("Bring schools from College Apps", systemImage: "square.and.arrow.down")
            }
            Button { sheet = .forwardEmails } label: {
                Label("Forward a portal setup email", systemImage: "envelope.arrow.triangle.branch")
            }
        } header: {
            ApplicationsSectionHeader(title: "More", count: nil)
        }
    }
}

/// Section title with a count, in the app's serif.
struct ApplicationsSectionHeader: View {
    let title: String
    let count: Int?
    /// Things here haven't been opened yet, so the count sits on the marker.
    var isNew = false

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.xs) {
            SectionTitle(title)
            if let count, isNew {
                NewCount(count: count).alignmentGuide(.firstTextBaseline) { $0[.bottom] - 4 }
            } else if let count {
                Text("\(count)").font(.forge(.subheadline, weight: .medium)).monospacedDigit().foregroundStyle(Theme.mute)
            }
        }
        
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

/// "3 working on · 2 waiting to hear · 1 admitted", as numbers across the top.
private struct ApplicationsSummary: View {
    let apps: [TrackedApplication]

    var body: some View {
        let counts = ApplicationsOrdering.stageCounts(apps)
        ViewThatFits(in: .horizontal) {
            HStack(spacing: Theme.Spacing.lg) { cells(counts) }
            VStack(alignment: .leading, spacing: Theme.Spacing.xs) { cells(counts) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, Theme.Spacing.xxs)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private func cells(_ counts: [(stage: AppStage, count: Int)]) -> some View {
        ForEach(counts, id: \.stage) { item in
            HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.xxs) {
                Text("\(item.count)").font(.forge(.title3, weight: .semibold)).monospacedDigit().foregroundStyle(Theme.ink)
                Text(item.stage.label.lowercased()).font(.forge(.footnote)).foregroundStyle(Theme.mute)
            }
        }
    }
}

#Preview {
    NavigationStack { ApplicationsStatusList(sheet: .constant(nil)) }
        .environment(PortalCheckModel())
        .previewEnvironment()
}
