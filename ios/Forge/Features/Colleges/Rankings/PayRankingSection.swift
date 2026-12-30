import SwiftUI

/// The Pay list on Official rankings, with a major picker.
struct PayRankingSection: View {
    @Bindable var model: PayRankingModel
    let query: String
    @Environment(WorkspaceStore.self) private var store
    @State private var showAll = false

    var body: some View {
        Section {
            Picker("Major", selection: $model.major) {
                Text("All graduates").tag(String?.none)
                ForEach(model.response?.majors ?? []) { Text($0.label).tag(String?.some($0.key)) }
            }
            .font(.forge(.body))
            .tint(Theme.mute)
            .disabled(model.response == nil)
            .onChange(of: model.major) { showAll = false }
        }
        .task(id: model.major) { await model.load(api: store.api) }

        if model.error != nil {
            Section {
                Text("Couldn’t load pay. Check your connection and try again.").foregroundStyle(Theme.mute)
                Button("Try again") { Task { await model.load(api: store.api) } }.buttonStyle(.forgeLink)
            }
        } else if let response = model.response, !model.isStale {
            rows(response)
        } else {
            ProgressView().frame(maxWidth: .infinity).forgeListControl()
        }
    }

    private func rows(_ response: PayRankingResponse) -> some View {
        let found = PayRanking.filter(response.rows, query: query)
        let shown = showAll ? found[...] : found.prefix(PayRanking.firstRows)
        return Section {
            if found.isEmpty {
                Text("No school on this list matches “\(query.trimmingCharacters(in: .whitespaces))”.").foregroundStyle(Theme.mute)
            }
            ForEach(shown) { PayRankingRowView(row: $0, config: store.config) }
            if shown.count < found.count {
                Button("Show all \(found.count.formatted())") { withMotion { showAll = true } }.buttonStyle(.forgeLink)
                    .font(.forge(.body, weight: .medium))
                    .foregroundStyle(Theme.ink)
            }
        } header: {
            VStack(alignment: .leading, spacing: 2) {
                SectionTitle(OfficialRankingList.pay.title).font(.forge(.subheadline, weight: .semibold)).foregroundStyle(Theme.ink)
                Text(response.note).foregroundStyle(Theme.mute)
            }
            .font(.forge(.footnote))
            
            .padding(.bottom, Theme.Spacing.xxs)
        }
    }
}

private struct PayRankingRowView: View {
    let row: PayRankingRow
    let config: AppConfig

    var body: some View {
        HStack(spacing: Theme.Spacing.sm) {
            Text("\(row.rank)")
                .font(.forge(.subheadline, weight: .semibold)).monospacedDigit()
                .foregroundStyle(Theme.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .frame(width: 40)
            SchoolLogo(name: row.name, path: row.logo, config: config, size: 36)
            VStack(alignment: .leading, spacing: 2) {
                Text(ForgeRankingFormat.name(row.name)).font(.forge(.body, weight: .medium)).foregroundStyle(Theme.ink)
                Text(row.detail).font(.forge(.caption)).foregroundStyle(Theme.mute)
            }
            Spacer(minLength: Theme.Spacing.xs)
            Text(ForgeRankingFormat.money(row.pay)).font(.forge(.subheadline, weight: .medium)).monospacedDigit().foregroundStyle(Theme.ink).fixedSize()
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
    }
}
