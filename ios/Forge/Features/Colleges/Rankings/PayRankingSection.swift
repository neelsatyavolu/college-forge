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
            .font(.forgeSans(.body))
            .tint(Theme.muted)
            .disabled(model.response == nil)
            .onChange(of: model.major) { showAll = false }
        }
        .task(id: model.major) { await model.load(api: store.api) }

        if model.error != nil {
            Section {
                Text("Couldn’t load pay. Check your connection and try again.").foregroundStyle(Theme.muted)
                Button("Try again") { Task { await model.load(api: store.api) } }
            }
        } else if let response = model.response, !model.isStale {
            rows(response)
        } else {
            ProgressView().frame(maxWidth: .infinity).listRowBackground(Color.clear)
        }
    }

    private func rows(_ response: PayRankingResponse) -> some View {
        let found = PayRanking.filter(response.rows, query: query)
        let shown = showAll ? found[...] : found.prefix(PayRanking.firstRows)
        return Section {
            if found.isEmpty {
                Text("No school on this list matches “\(query.trimmingCharacters(in: .whitespaces))”.").foregroundStyle(Theme.muted)
            }
            ForEach(shown) { PayRankingRowView(row: $0, config: store.config) }
            if shown.count < found.count {
                Button("Show all \(found.count.formatted())") { showAll = true }
                    .font(.forgeSans(.body).weight(.medium))
                    .foregroundStyle(Theme.accent)
            }
        } header: {
            VStack(alignment: .leading, spacing: 2) {
                Text(OfficialRankingList.pay.title).font(.forgeSans(.subheadline).weight(.semibold)).foregroundStyle(Theme.ink)
                Text(response.note).foregroundStyle(Theme.muted)
            }
            .font(.forgeSans(.footnote))
            .textCase(nil)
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
                .font(.forgeNumber(.subheadline, weight: .semibold))
                .foregroundStyle(Theme.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .frame(width: 40)
            SchoolLogo(name: row.name, path: row.logo, config: config, size: 36)
            VStack(alignment: .leading, spacing: 2) {
                Text(ForgeRankingFormat.name(row.name)).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
                Text(row.detail).font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
            }
            Spacer(minLength: Theme.Spacing.xs)
            Text(ForgeRankingFormat.money(row.pay)).font(.forgeNumber(.subheadline)).foregroundStyle(Theme.ink).fixedSize()
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
    }
}
