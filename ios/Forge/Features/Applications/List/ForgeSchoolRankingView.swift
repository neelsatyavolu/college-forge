import SwiftUI

/// One school in the Forge ranking: its place in each part and the figures behind it.
struct ForgeSchoolRankingView: View {
    let id: Int
    @Environment(WorkspaceStore.self) private var store
    @Environment(ForgeRankingModel.self) private var model
    @State private var pickingMajors = false

    var body: some View {
        if let response = model.response, let row = response.row(id) {
            list(row, response)
        } else {
            MissingPageView(systemImage: "list.number", title: "Not in the ranking", message: "Go back to the list and pick another college.", back: "Back to the list")
                .forgeScreenBackground()
        }
    }

    private func list(_ row: ForgeRankingRow, _ response: ForgeRankingResponse) -> some View {
        ForgeList {
            Section { summary(row, response) } footer: { SectionNote {
                if !row.listed { Text(ForgeRankingFormat.outside(count: response.count)) }
            } }
            Section {
                majorsRow(row, response)
                ForEach(response.mine.filter { $0.school == id }, id: \.appId) { mine in
                    NavigationLink("Open your application", value: ApplicationRoute(id: mine.appId))
                        .font(.forge(.subheadline))
                }
            }
            places(row, count: response.count)
            RankingOutcomeSections(row: row)
            campus(row)
            Section(header: SectionTitle("Published ranks")) {
                if row.lac != nil && row.usn == nil {
                    RankingFact("U.S. News liberal arts", rank(row.lac))
                } else {
                    RankingFact("U.S. News", rank(row.usn))
                }
                RankingFact("Forbes", rank(row.forbes))
            }
            Section {} footer: { RankingMethodFooter(config: store.config) }
        }
        .forgeBar(ForgeRankingFormat.name(row.name))
        .navigationBarTitleDisplayMode(.inline)
        .forgeScreenBackground()
        .sheet(isPresented: $pickingMajors) { majorsSheet(row, response) }
    }

    private func summary(_ row: ForgeRankingRow, _ response: ForgeRankingResponse) -> some View {
        HStack(spacing: Theme.Spacing.md) {
            SchoolLogo(name: row.name, path: row.logo, config: store.config, size: 56)
            VStack(alignment: .leading, spacing: 4) {
                Text(ForgeRankingFormat.place(row.rank, listed: row.listed))
                    .font(.forgeTitle(.title, weight: .semibold)).foregroundStyle(Theme.ink)
                Text("\(row.city), \(row.state)").font(.forge(.subheadline)).foregroundStyle(Theme.mute)
                if let likely = ForgeRankingFormat.likely(row) {
                    Text(likely).font(.forge(.caption)).foregroundStyle(Theme.mute)
                }
            }
            Spacer(minLength: Theme.Spacing.xs)
            VStack(alignment: .trailing, spacing: 2) {
                Text(row.score.formatted(.number.precision(.fractionLength(1))))
                    .font(.forge(.title3, weight: .semibold)).monospacedDigit().foregroundStyle(Theme.ink)
                Text("of 100").font(.forge(.caption)).foregroundStyle(Theme.mute)
            }
            .accessibilityElement(children: .combine)
            .accessibilityLabel("Score \(row.score.formatted()) of 100")
        }
        .padding(.vertical, Theme.Spacing.xxs)
    }

    @ViewBuilder private func majorsRow(_ row: ForgeRankingRow, _ response: ForgeRankingResponse) -> some View {
        RankingFact("Scored on", ForgeRankingFormat.scoredOn(row, in: response))
        ForEach(row.also ?? [], id: \.self) { other in
            RankingFact("\(response.majorLabel(other.major)) would be", "#\(other.career) for career")
        }
        if response.canPickMajors(at: row) {
            Button { pickingMajors = true } label: {
                HStack(spacing: Theme.Spacing.xs) {
                    Text("Majors here").foregroundStyle(Theme.ink)
                    Spacer()
                    Text(response.majorList(row.ownMajors ?? [], none: "Same as everywhere"))
                        .foregroundStyle(Theme.mute)
                        .multilineTextAlignment(.trailing)
                    Image(systemName: "chevron.right").font(.forge(.footnote, weight: .semibold)).foregroundStyle(Theme.mute)
                }
                .font(.forge(.subheadline))
            }
            .accessibilityHint("Changes the majors that count at this school")
        }
    }

    private func majorsSheet(_ row: ForgeRankingRow, _ response: ForgeRankingResponse) -> some View {
        RankingMajorsSheet(
            title: "Majors here",
            note: "Pick what you’d study at \(ForgeRankingFormat.name(row.name)). Only majors it offers are listed.",
            noneLabel: "Same as everywhere",
            majors: response.majors.filter { row.offers.contains($0.key) },
            selected: row.ownMajors ?? []
        ) { try await model.setMajors($0, school: row.id, api: store.api) }
    }

    private func places(_ row: ForgeRankingRow, count: Int) -> some View {
        Section {
            RankingPlaceRow("Career outcomes", share: "66%", place: row.parts.career, count: count)
            RankingPlaceRow("Pay", place: row.pillars.pay, count: count)
            RankingPlaceRow("Getting a job", place: row.pillars.job, count: count)
            RankingPlaceRow("Getting rich", place: row.pillars.rich, count: count)
            RankingPlaceRow("Pay growth", place: row.pillars.growth, count: count)
            RankingPlaceRow("Campus life", share: "15%", place: row.parts.campus, count: count, missing: "no grades")
            RankingPlaceRow("U.S. News and Forbes", share: "19%", place: row.parts.published, count: count, missing: "not listed")
        } header: {
            SectionTitle("Place in each part, of \(count)")
        }
    }

    private func campus(_ row: ForgeRankingRow) -> some View {
        Section(header: SectionTitle("Niche grades")) {
            if row.niche?.campus == nil, row.niche?.dorms == nil, row.niche?.food == nil {
                Text("No grades on file").font(.forge(.subheadline)).foregroundStyle(Theme.mute)
            } else {
                RankingFact("Campus", row.niche?.campus ?? "—")
                RankingFact("Dorms", row.niche?.dorms ?? "—")
                RankingFact("Food", row.niche?.food ?? "—")
            }
            if let url = ExploreLinks.safeURL(row.niche?.url ?? "") {
                Link("See it on Niche", destination: url).buttonStyle(.forgeLink).font(.forge(.subheadline)).foregroundStyle(Theme.ink)
            }
        }
    }

    private func rank(_ value: Int?) -> String { value.map { "#\($0)" } ?? "Not ranked" }
}

/// A label with a figure on the right.
struct RankingFact: View {
    let label: String
    let value: String

    init(_ label: String, _ value: String) {
        self.label = label
        self.value = value
    }

    var body: some View {
        LabeledContent(label) {
            Text(value).font(.forge(.subheadline, weight: value.contains(where: \.isNumber) ? .medium : .regular)).foregroundStyle(Theme.ink).multilineTextAlignment(.trailing)
        }
        .font(.forge(.subheadline))
    }
}

/// A part of the ranking with the school's place in it. Career outcomes' own parts sit indented under it.
private struct RankingPlaceRow: View {
    let label: String
    /// The part's share of the score; nil for a piece of career outcomes.
    let share: String?
    let place: Int?
    let count: Int
    /// What to say when the school has no place in the part.
    let missing: String

    init(_ label: String, share: String? = nil, place: Int?, count: Int, missing: String = "no data") {
        self.label = label
        self.share = share
        self.place = place
        self.count = count
        self.missing = missing
    }

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.xs) {
            Text(label)
                .font(.forge(.subheadline).weight(share == nil ? .regular : .semibold))
                .foregroundStyle(share == nil ? Theme.body : Theme.ink)
                .padding(.leading, share == nil ? Theme.Spacing.md : 0)
            if let share { Text(share).font(.forge(.caption, weight: .medium)).monospacedDigit().foregroundStyle(Theme.mute) }
            Spacer(minLength: Theme.Spacing.xs)
            Text(place.map { "#\($0)" } ?? missing)
                .font(.forge(.subheadline, weight: share == nil ? .regular : .semibold)).monospacedDigit()
                .foregroundStyle(Theme.ink)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(label)\(share.map { ", \($0) of the score" } ?? ""): \(place.map { "number \($0) of \(count)" } ?? missing)")
    }
}
