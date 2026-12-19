import SwiftUI

/// The Kickstart tab of Career rankings (app/rankings/KickstartView.tsx): how well each college launches careers.
/// Loads /data/kickstart-ranking.json only when opened.
struct KickstartListView<Strip: View>: View {
    @ViewBuilder let strip: () -> Strip
    @Environment(WorkspaceStore.self) private var store
    @State private var data: KickstartData?
    @State private var error: APIError?
    @State private var query = ""

    var body: some View {
        List {
            Section {
                strip()
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
            }
            .listSectionSpacing(Theme.Spacing.xs)
            content
        }
        .listStyle(.insetGrouped)
        .contentMargins(.top, Theme.Spacing.xxs, for: .scrollContent)
        .searchable(text: $query, prompt: "Find a college")
        .refreshable { await load() }
        .task { if data == nil { await load() } }
    }

    @ViewBuilder private var content: some View {
        if let data {
            let rows = Kickstart.filter(data.colleges, query: query)
            Section {
                ForEach(rows) { college in
                    NavigationLink(value: KickstartDetailRoute(college: college, weights: data.weights, used: data.used, shown: data.shown ?? [])) {
                        KickstartRow(college: college, used: data.used)
                    }
                }
                if rows.isEmpty {
                    Text("No college here matches.").foregroundStyle(Theme.muted)
                }
            } header: {
                header(data)
            }
            if !data.unranked.isEmpty, query.isEmpty {
                Section {
                    DisclosureGroup("Not ranked (\(data.unranked.count))") {
                        ForEach(data.unranked, id: \.key) { item in
                            Text("\(Text(item.name).bold()): \(item.reason)").font(.forgeSans(.callout))
                        }
                    }
                }
            }
        } else if let error {
            Section {
                ErrorStateView(error: error) { await load() }
                    .listRowBackground(Color.clear)
            }
        } else {
            Section {
                Text("Loading the ranking…").foregroundStyle(Theme.muted).listRowBackground(Color.clear)
            }
        }
    }

    private func header(_ data: KickstartData) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("Ranked on getting your career started").font(.forgeSans(.subheadline).weight(.semibold)).foregroundStyle(Theme.ink)
            Text("\(data.colleges.count) colleges: the U.S. News top 100 national universities and top 50 liberal arts colleges on one list. \(data.reporters) publish a usable outcomes report; the rest are ranked with estimates and wider ranges. The small number under each rank is its likely range. Tap a college for its figures and sources.")
                .foregroundStyle(Theme.muted)
        }
        .font(.forgeSans(.footnote))
        .textCase(nil)
        .padding(.bottom, Theme.Spacing.xxs)
    }

    private func load() async {
        do {
            data = try await store.api.kickstartRanking()
            error = nil
        } catch {
            let apiError = APIError.wrap(error)
            guard apiError != .cancelled, !Task.isCancelled else { return }
            if data == nil { self.error = apiError }
        }
    }
}

/// One college: rank and likely range, name, place, notes, score bar and the scored rates.
private struct KickstartRow: View {
    let college: KickstartCollege
    let used: [String]

    private static let columns: [(String, String)] = [
        ("quality", "Job quality"), ("outcome", "Outcomes"), ("internship", "Internships"), ("launch", "Working"),
    ]

    var body: some View {
        HStack(alignment: .top, spacing: Theme.Spacing.sm) {
            VStack(spacing: 0) {
                Text("\(college.rank)")
                    .font(.forgeNumber(.headline, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                if let range = Kickstart.range(college.range) {
                    Text(range).font(.forgeNumber(.caption2)).foregroundStyle(Theme.mutedSoft)
                }
            }
            .frame(width: 40)
            VStack(alignment: .leading, spacing: 3) {
                Text(college.name).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
                Text(Kickstart.place(college)).font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
                let notes = Kickstart.notes(college)
                if !notes.isEmpty {
                    Text(notes.joined(separator: " · ")).font(.forgeSans(.caption)).foregroundStyle(Theme.mutedSoft).lineLimit(2)
                }
                RankingsScoreBar(score: Kickstart.round(college.score)).padding(.top, 2)
                Text(rates).font(.forgeNumber(.caption)).foregroundStyle(Theme.body)
            }
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
    }

    private var rates: String {
        Self.columns.filter { used.contains($0.0) }
            .map { "\($0.1) \(Kickstart.show($0.0, college.measures[$0.0]))" }
            .joined(separator: " · ")
    }
}
