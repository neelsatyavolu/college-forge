import SwiftUI

/// GET /api/rankings/list: the web List tab, computed on the server (public/hub/rank-list.js).
struct RankListResponse: Decodable, Sendable {
    struct Row: Decodable, Sendable, Identifiable, Hashable {
        let id: String
        let name: String
        /// Place on the list; nil for a school no ranking covers.
        let position: Int?
        /// Weighted average rank, to one decimal; nil when unranked.
        let average: Double?
        /// "USN #12 · Forbes #9 · …", or "Not ranked".
        let summary: String
        /// The same ranks spelled out, for VoiceOver.
        let detail: String
        /// "admitted", "committed", or nil.
        let outcome: String?
    }

    let rows: [Row]
    let copyText: String
}

extension APIClient {
    func rankList() async throws -> RankListResponse {
        try await get("/api/rankings/list")
    }
}


/// "List" view: every application ordered by the average of five rankings, like the website's List tab.
/// "Rank + chances" re-sorts it by average rank ÷ the chance estimate.
struct ApplicationsRankList: View {
    let picker: ApplicationsModePicker
    @Environment(WorkspaceStore.self) private var store
    @Environment(Router.self) private var router
    @AppStorage("forge.rankList.mode") private var mode: ListRankMode = .rank
    @AppStorage("forge.colleges.segment") private var collegesSegment: CollegesSegment = .forYou
    @State private var response: RankListResponse?
    @State private var error: APIError?
    @State private var copied = false

    var body: some View {
        List {
            Section { picker }
            Section { careerRankingsLink }
            content
        }
        .listStyle(.insetGrouped)
        .listSectionSpacing(.compact)
        .refreshable {
            await store.refresh()
            await load()
        }
        // Reload when schools are added, removed, renamed or change status.
        .task(id: reloadKey) { await load() }
    }

    /// The website's List switch ("Your schools / Career rankings"): career rankings live on the Colleges tab.
    private var careerRankingsLink: some View {
        Button {
            collegesSegment = .rankings
            router.popToRoot(.colleges)
            router.selectedTab = .colleges
        } label: {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Career rankings").font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
                    Text("Every college ranked on careers in your majors").font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
                }
                Spacer()
                Image(systemName: "chevron.right").font(.forgeSans(.footnote).weight(.semibold)).foregroundStyle(Theme.mutedSoft)
            }
        }
        .accessibilityHint("Opens Career rankings on the Colleges tab")
    }

    @ViewBuilder private var content: some View {
        if store.applications.isEmpty {
            ContentUnavailableView(
                "No schools yet",
                systemImage: "list.number",
                description: Text("Add schools and they’ll show up here, ranked.")
            )
            .listRowBackground(Color.clear)
        } else if let response {
            modeSection
            rows(response)
        } else if error != nil {
            ContentUnavailableView {
                Label("Couldn’t load the rankings", systemImage: "exclamationmark.triangle")
            } description: {
                Text("Check your connection and try again.")
            } actions: {
                Button("Try again") { Task { await load() } }
            }
            .listRowBackground(Color.clear)
        } else {
            ProgressView().frame(maxWidth: .infinity).listRowBackground(Color.clear)
        }
    }

    private var modeSection: some View {
        Section {
            Picker("Order the list by", selection: $mode.animation(.snappy)) {
                ForEach(ListRankMode.allCases) { Text($0.title).tag($0) }
            }
            .pickerStyle(.segmented)
            .listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets())
            .sensoryFeedback(.selection, trigger: mode)
        } footer: {
            if mode == .chances {
                Text(noEstimates
                     ? "No chance estimates yet. Run them on your Shortlist."
                     : "Average rank ÷ your chance: a #10 school at 50% sits level with a #20 at 100%.")
            }
        }
    }

    private func rows(_ response: RankListResponse) -> some View {
        Section {
            if mode == .chances {
                ForEach(Array(chanceRows.enumerated()), id: \.element.id) { index, item in
                    link(item.row, position: item.row.average == nil || item.group > 1 ? nil : index + 1, chance: .some(item.chance))
                }
            } else {
                ForEach(response.rows) { row in link(row, position: row.position, chance: nil) }
            }
        } header: {
            HStack {
                ApplicationsSectionHeader(title: "Ranked list", count: nil, tone: nil)
                Spacer()
                Button(copied ? "Copied" : "Copy colleges", action: { copy(copyText(response)) })
                    .font(.forgeSans(.footnote).weight(.medium))
                    .textCase(nil)
            }
        } footer: {
            Text("U.S. News, Forbes, WSJ, your own career ranking (My path, with the majors you picked there) and the Kickstart ranking (how well a college launches careers) count equally. Liberal arts, career and Kickstart ranks count at the national rank of the same standing, and a list a school isn’t on is left out.")
        }
    }

    private func link(_ row: RankListResponse.Row, position: Int?, chance: Int??) -> some View {
        NavigationLink(value: ApplicationRoute(id: row.id)) {
            ListRankRow(row: row, position: position, chance: chance, logo: app(row.id)?.logo, config: store.config)
        }
    }

    private var chanceRows: [ListChanceRow] {
        ListRankOrder.chanceOrder(response?.rows ?? [], stage: stage, estimate: estimate)
    }

    private var noEstimates: Bool { ListRankOrder.noEstimates(chanceRows, stage: stage) }

    private func copyText(_ response: RankListResponse) -> String {
        guard mode == .chances else { return response.copyText }
        return ListRankOrder.copyText(response.copyText, rows: response.rows, order: chanceRows.map(\.id))
    }

    private func app(_ id: String) -> TrackedApplication? { store.application(id: id) }
    private func stage(_ id: String) -> AppStage? { app(id)?.status.stage }
    private func estimate(_ id: String) -> Int? {
        app(id).flatMap { CollegesOdds.forApp($0, in: store.workspace) }?.percent
    }

    private var reloadKey: [String] {
        store.applications.map { "\($0.id)|\($0.name)|\($0.status.rawValue)|\($0.round)" }
    }

    private func load() async {
        guard !store.applications.isEmpty else { return }
        do {
            let next = try await store.api.rankList()
            response = next
            error = nil
        } catch {
            let apiError = APIError.wrap(error)
            guard apiError != .cancelled, !Task.isCancelled else { return }
            if response == nil { self.error = apiError }
        }
    }

    private func copy(_ text: String) {
        UIPasteboard.general.string = text
        Haptics.selection()
        copied = true
        Task {
            try? await Task.sleep(for: .seconds(1.8))
            copied = false
        }
    }
}
