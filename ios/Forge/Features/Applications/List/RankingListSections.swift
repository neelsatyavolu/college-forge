import SwiftUI

/// Opens one school's page in the Forge ranking.
struct ForgeSchoolRoute: Hashable {
    /// The school's College Scorecard id.
    let id: Int
}

/// "My schools": the student's applications by rank, or by rank and chances.
struct RankingMineSection: View {
    let items: [ListRankItem]
    let mode: ListRankMode
    var majorsPrompt: String?
    @Environment(WorkspaceStore.self) private var store
    @Environment(Router.self) private var router
    @State private var copied = false
    @State private var copiedPrompt = false

    var body: some View {
        if items.isEmpty {
            EmptyStateView(systemImage: "list.number", title: "No schools yet", message: "Add schools and they’ll show up here, ranked.",
                           actionTitle: "Explore colleges") { router.selectedTab = .colleges }
            .forgeListControl()
        } else {
            Section {
                RankingShareRow()
                if let majorsPrompt {
                    Button { copyPrompt(majorsPrompt) } label: {
                        Label(copiedPrompt ? "Copied. Paste it into your AI agent." : "Copy prompt to select majors", systemImage: copiedPrompt ? "checkmark" : "doc.on.doc").contentTransition(.symbolEffect(.replace))
                    }
                }
            } footer: { SectionNote {
                Text("Your link shows your schools, their ranks and your majors, never decisions, chances or essays." + (majorsPrompt == nil ? "" : " The prompt has an AI agent connected to Forge set the majors you could switch into at each school."))
            } }
            .font(.forge(.subheadline, weight: .medium))
            section
        }
    }

    private var section: some View {
        let chances = mode == .chances ? ListRankOrder.chanceOrder(items, stage: stage, estimate: estimate) : []
        return Section {
            if mode == .chances {
                ForEach(Array(chances.enumerated()), id: \.element.id) { index, row in
                    link(row.item, position: row.group > 1 ? nil : index + 1, chance: .some(row.chance))
                }
            } else {
                ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                    link(item, position: item.rank == nil ? nil : index + 1, chance: nil)
                }
            }
        } header: {
            HStack {
                ApplicationsSectionHeader(title: "Your schools", count: items.count)
                Spacer()
                Button(copied ? "Copied" : "Copy colleges") { copy(mode == .chances ? chances.map(\.item) : items) }
                    .font(.forge(.footnote, weight: .medium))
                    
            }
        } footer: { SectionNote {
            VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                if mode == .chances {
                    Text(ListRankOrder.noEstimates(chances, stage: stage)
                         ? "No chance estimates yet. Run them on your Shortlist."
                         : "Forge rank ÷ your chance: a #10 school at 50% sits level with a #20 at 100%.")
                }
                RankingMethodFooter(config: store.config)
            }
        } }
    }

    /// The school's ranking page, or the application itself when there is nothing to show about its rank.
    @ViewBuilder private func link(_ item: ListRankItem, position: Int?, chance: Int??) -> some View {
        let row = ListRankRow(row: item, position: position, chance: chance, logo: store.application(id: item.id)?.logo ?? item.logo, config: store.config)
        if let school = item.school {
            NavigationLink(value: ForgeSchoolRoute(id: school)) { row }
        } else {
            NavigationLink(value: ApplicationRoute(id: item.id)) { row }
        }
    }

    private func stage(_ id: String) -> AppStage? { store.application(id: id)?.status.stage }

    private func estimate(_ id: String) -> Int? {
        store.application(id: id).flatMap { CollegesOdds.forApp($0, in: store.workspace) }?.percent
    }

    private func copyPrompt(_ prompt: String) {
        UIPasteboard.general.string = prompt
        Haptics.selection()
        copiedPrompt = true
        Task {
            try? await Task.sleep(for: .seconds(3))
            copiedPrompt = false
        }
    }

    private func copy(_ items: [ListRankItem]) {
        UIPasteboard.general.string = ListRankOrder.copyText(items)
        Haptics.selection()
        copied = true
        Task {
            try? await Task.sleep(for: .seconds(1.8))
            copied = false
        }
    }
}

/// "All colleges": every ranked school, plus the student's own outside the ranking.
struct RankingAllSection: View {
    let response: ForgeRankingResponse
    let query: String
    @Environment(WorkspaceStore.self) private var store

    var body: some View {
        let shown = ForgeRankingFormat.filter(response.rows, query: query)
        Section {
            if shown.isEmpty {
                Text("No college matches “\(query.trimmingCharacters(in: .whitespaces))”.").foregroundStyle(Theme.mute)
            }
            ForEach(shown) { row in
                NavigationLink(value: ForgeSchoolRoute(id: row.id)) {
                    RankingSchoolRow(row: row, scoredOn: ForgeRankingFormat.scoredOn(row, in: response, short: true), config: store.config)
                }
            }
        } header: {
            HStack(alignment: .firstTextBaseline) {
                ApplicationsSectionHeader(title: "The Forge ranking", count: response.count)
                Spacer()
                Text("Score, 4-year pay").font(.forge(.footnote)).foregroundStyle(Theme.mute)
            }
        } footer: { SectionNote {
            RankingMethodFooter(config: store.config)
        } }
    }
}

/// One college: rank, logo, name, where it is and what it is scored on, score and pay 4 years out.
struct RankingSchoolRow: View {
    let row: ForgeRankingRow
    let scoredOn: String
    let config: AppConfig

    var body: some View {
        HStack(spacing: Theme.Spacing.sm) {
            VStack(spacing: 0) {
                if !row.listed { Text("about").font(.forge(.caption2)).foregroundStyle(Theme.mute) }
                Text("\(row.rank)")
                    .font(.forge(.subheadline, weight: .semibold)).monospacedDigit()
                    .foregroundStyle(Theme.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
            }
            .frame(width: 32)
            SchoolLogo(name: row.name, path: row.logo, config: config, size: 36)
            VStack(alignment: .leading, spacing: 2) {
                Text(ForgeRankingFormat.name(row.name)).font(.forge(.body, weight: .medium)).foregroundStyle(Theme.ink)
                Text("\(row.city), \(row.state) · \(scoredOn)").font(.forge(.caption)).foregroundStyle(Theme.mute)
            }
            Spacer(minLength: Theme.Spacing.xs)
            VStack(alignment: .trailing, spacing: 2) {
                Text(score).font(.forge(.subheadline, weight: .semibold)).monospacedDigit().foregroundStyle(Theme.ink)
                if let pay { Text(pay).font(.forge(.caption, weight: .medium)).monospacedDigit().foregroundStyle(Theme.mute) }
            }
            .fixedSize()
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(ForgeRankingFormat.place(row.rank, listed: row.listed)) \(ForgeRankingFormat.name(row.name)), \(row.city), \(row.state). Scored on: \(scoredOn). Score \(score).\(pay.map { " Median pay 4 years out \($0)" } ?? "")")
    }

    private var pay: String? { ForgeRankingFormat.fourYearPay(row) }
    private var score: String { row.score.formatted(.number.precision(.fractionLength(1))) }
}
