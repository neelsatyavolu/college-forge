import SwiftUI

/// The publishers' own lists in their own order, and colleges by published federal pay.
struct OfficialRankingsView: View {
    enum LoadState {
        case loading, loaded(OfficialRankings), failed(APIError)
    }

    @Environment(WorkspaceStore.self) private var store
    @AppStorage("forge.officialRankings.list") private var list: OfficialRankingList = .usn
    @State private var state = LoadState.loading
    @State private var query = ""
    @State private var pay = PayRankingModel()
    @Environment(Router.self) private var router

    var body: some View {
        content
            .task { if case .loading = state { await load() } }
    }

    @ViewBuilder private var content: some View {
        switch state {
        case .loading:
            LoadingView(label: "Loading the rankings…")
        case .failed(let error):
            ErrorStateView(error: error) { await load() }
        case .loaded(let data):
            rows(data)
        }
    }

    private func load() async {
        do {
            state = .loaded(try await store.api.officialRankings())
        } catch {
            let apiError = APIError.wrap(error)
            if apiError != .cancelled { state = .failed(apiError) }
        }
    }

    private func rows(_ data: OfficialRankings) -> some View {
        ForgeList {
            Section {
                ForgeSegments(label: "Ranking", selection: $list, options: OfficialRankingList.allCases.map { ($0, $0.label) })
                    .forgeListControl()
            }

            Section {
                Button { router.openApplications(mode: "list") } label: {
                    Label("See the Forge ranking", systemImage: "list.number").font(.forge(.body)).foregroundStyle(Theme.ink)
                }
                .accessibilityHint("Opens the List view on the Applications tab")
            }

            if list == .pay {
                PayRankingSection(model: pay, query: query)
            } else {
                published(data)
            }
        }
        .contentMargins(.top, Theme.Spacing.xxs, for: .scrollContent)
        .forgeSearch(text: $query, prompt: "Search this list")
    }

    private func published(_ data: OfficialRankings) -> some View {
        let rows = data.lists[list.rawValue] ?? []
        let shown = OfficialRankingMatch.filter(rows, query: query)
        return Section {
            if shown.isEmpty {
                Text("No school on this list matches “\(query.trimmingCharacters(in: .whitespaces))”.")
                    .foregroundStyle(Theme.mute)
            }
            ForEach(shown, id: \.self) { row in
                NavigationLink(value: OfficialRankingRoute(row: row, list: list.rawValue)) {
                    OfficialRankingRowView(row: row, config: store.config)
                }
            }
        } header: {
            VStack(alignment: .leading, spacing: 2) {
                SectionTitle(list.title).font(.forge(.subheadline, weight: .semibold)).foregroundStyle(Theme.ink)
                Text(sourceLine(data, rows: rows.count)).foregroundStyle(Theme.mute)
            }
            .font(.forge(.footnote))
            
            .padding(.bottom, Theme.Spacing.xxs)
        } footer: { SectionNote {
            Text("Ranks are copied from each publisher. Admit rate and SAT come from U.S. News and the College Scorecard where we have them, otherwise Forbes; setting from U.S. News; cost, salary and size from Forbes. Forge’s list here covers all majors; pick yours on the Ranked list page, in Applications under List.")
                .padding(.top, Theme.Spacing.xs)
        } }
    }

    private func sourceLine(_ data: OfficialRankings, rows: Int) -> String {
        var line = data.edition(for: list).map { "\($0) · " } ?? ""
        line += list == .forge ? "\(rows) colleges" : "top \(list.top)"
        if list != .forge, rows > list.top { line += " (\(rows) with ties)" }
        return line
    }
}

private struct OfficialRankingRowView: View {
    let row: OfficialRankingRow
    let config: AppConfig

    var body: some View {
        HStack(spacing: Theme.Spacing.sm) {
            Text("\(row.rank)")
                .font(.forge(.subheadline, weight: .medium)).monospacedDigit()
                .foregroundStyle(Theme.mute)
                .frame(minWidth: 26, alignment: .leading)
            SchoolLogo(name: row.name, path: row.logo, config: config, size: 36)
            VStack(alignment: .leading, spacing: 2) {
                Text(row.name).font(.forge(.body, weight: .medium)).foregroundStyle(Theme.ink)
                if !row.place.isEmpty { Text(row.place).font(.forge(.caption)).foregroundStyle(Theme.mute) }
            }
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
    }
}

/// One school on an official list: its facts and where it lands on the other lists.
struct OfficialRankingDetailView: View {
    let row: OfficialRankingRow
    let list: String
    @Environment(WorkspaceStore.self) private var store
    @Environment(CollegesExploreModel.self) private var explore
    @State private var isAdding = false
    @State private var error: APIError?

    var body: some View {
        ForgeList {
            Section {
                HStack(spacing: Theme.Spacing.md) {
                    SchoolLogo(name: row.name, path: row.logo, config: store.config, size: 56)
                    VStack(alignment: .leading, spacing: 4) {
                        Text("#\(row.rank)").font(.forgeTitle(.title, weight: .semibold)).foregroundStyle(Theme.ink)
                        Text(OfficialRankingList.otherLabel(list)).font(.forge(.subheadline)).foregroundStyle(Theme.mute)
                        if !row.place.isEmpty { Text(row.place).font(.forge(.caption)).foregroundStyle(Theme.mute) }
                    }
                }
                .padding(.vertical, Theme.Spacing.xxs)
            }
            actions
            if facts.isEmpty {
                Section { Text("No admissions or cost figures on file for this school.").foregroundStyle(Theme.mute) }
            } else {
                Section(header: SectionTitle("Facts")) {
                    ForEach(facts, id: \.0) { fact($0.0, $0.1) }
                }
            }
            Section(header: SectionTitle("Also ranked")) {
                if others.isEmpty {
                    Text("Not on the other lists here.").foregroundStyle(Theme.mute)
                } else {
                    ForEach(others, id: \.0) { fact(OfficialRankingList.otherLabel($0.0), "#\($0.1)") }
                }
            }
            if let site = row.facts?.website, let url = URL(string: "https://\(site)") {
                Section {
                    Link(site.replacingOccurrences(of: "www.", with: ""), destination: url).buttonStyle(.forgeLink)
                        .foregroundStyle(Theme.ink)
                }
            }
        }
        .forgeBar(row.name)
        .navigationBarTitleDisplayMode(.inline)
        .forgeScreenBackground()
        .task { await explore.loadBrowse(api: store.api) }
        .errorAlert($error)
    }

    /// Open in Explore and Add to shortlist, for a school Explore's catalog knows.
    @ViewBuilder private var actions: some View {
        if let item = OfficialRankingMatch.item(for: row, in: OfficialRankingMatch.index(explore.browseItems)) {
            let college = item.college
            Section {
                NavigationLink(value: CollegesDetailRoute(college: college)) {
                    Label("Open in Explore", systemImage: "building.columns").foregroundStyle(Theme.ink)
                }
                if let saved = store.shortlistCollege(matching: college) {
                    NavigationLink(value: ShortlistSchoolRoute(slug: saved.slug)) {
                        Label("On your shortlist", systemImage: "checkmark.circle").foregroundStyle(Theme.good)
                    }
                } else {
                    Button { Task { await add(college) } } label: {
                        HStack {
                            Label("Add to shortlist", systemImage: "plus")
                            if isAdding { Spacer(); ProgressView() }
                        }
                    }
                    .tint(Theme.ink)
                    .disabled(isAdding)
                }
            }
        }
    }

    private func add(_ college: College) async {
        isAdding = true
        defer { isAdding = false }
        do {
            try await store.shortlistAdd(college)
            Haptics.success()
        } catch {
            self.error = APIError.wrap(error)
            Haptics.error()
        }
    }

    private var facts: [(String, String)] {
        let f = row.facts
        var out: [(String, String?)] = [
            ("Admit rate", f?.admitRate.map { "\($0.formatted(.number.precision(.fractionLength(0...1))))%" }),
            ("SAT middle 50%", f?.sat),
            ("Sticker cost / yr", f?.cost.map(Self.money)),
            ("Median salary (Forbes)", f?.salary.map(Self.money)),
            ("Undergraduates", f?.undergrads.map { Int($0.rounded()).formatted() }),
            ("Setting", f?.setting),
        ]
        if list == "niche", let reviews = row.reviews {
            out.append(("Niche reviews", row.stars.map { "\($0.formatted()) ★ from \(reviews.formatted())" } ?? reviews.formatted()))
        }
        return out.compactMap { label, value in value.map { (label, $0) } }
    }

    private var others: [(String, Int)] {
        let order = OfficialRankingList.allCases.map(\.rawValue)
        return (row.elsewhere ?? [:]).sorted { (order.firstIndex(of: $0.key) ?? 9) < (order.firstIndex(of: $1.key) ?? 9) }
            .map { ($0.key, $0.value) }
    }

    private static func money(_ v: Double) -> String {
        "$" + Int(v.rounded()).formatted()
    }

    private func fact(_ label: String, _ value: String) -> some View {
        LabeledContent(label) {
            Text(value).font(.forge(.subheadline, weight: .medium)).monospacedDigit().foregroundStyle(Theme.ink).multilineTextAlignment(.trailing)
        }
        .font(.forge(.subheadline))
    }
}
