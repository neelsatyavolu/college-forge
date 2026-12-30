import SwiftUI

/// One of the student's schools on the ranked list. With chances, the trailing figure is the chance estimate.
struct ListRankRow: View {
    let row: ListRankItem
    /// The place on the student's own list; nil leaves the column blank.
    let position: Int?
    /// Set in "Rank + chances": the chance estimate, or nil for "—".
    let chance: Int??
    let logo: String?
    let config: AppConfig

    var body: some View {
        HStack(spacing: Theme.Spacing.sm) {
            Text(position.map(String.init) ?? "")
                .font(.forge(.subheadline, weight: .semibold)).monospacedDigit()
                .foregroundStyle(Theme.mute)
                .frame(width: 24, alignment: .trailing)
            SchoolLogo(name: row.name, path: logo, config: config, size: 36)
            VStack(alignment: .leading, spacing: 3) {
                Text(row.name).font(.forge(.body, weight: .medium)).foregroundStyle(Theme.ink)
                secondLine.font(.forge(.caption)).foregroundStyle(Theme.mute)
            }
            Spacer(minLength: Theme.Spacing.xs)
            VStack(alignment: .trailing, spacing: 0) {
                if chance == nil, row.isOutside { Text("about").font(.forge(.caption2)).foregroundStyle(Theme.mute) }
                Text(trailing)
                    .font(.forge(.headline, weight: .semibold)).monospacedDigit()
                    .foregroundStyle(Theme.ink)
            }
            .fixedSize()
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel(accessibilityText)
    }

    /// The Forge rank is only spelled out here when the trailing figure is the chance.
    private var detail: String { row.rank == nil || chance != nil ? row.summary : row.published }

    /// "Admitted · U.S. News #15 · Forbes #9".
    private var secondLine: Text {
        guard let outcome = row.outcome else { return Text(detail) }
        let label = Text(outcome == "committed" ? "Committed" : "Admitted").foregroundStyle(Theme.good).fontWeight(.semibold)
        return detail.isEmpty ? label : Text("\(label) · \(detail)")
    }

    private var trailing: String {
        if let chance { return chance.map { "\($0)%" } ?? "—" }
        return row.rank.map { "#\($0)" } ?? "—"
    }

    private var accessibilityText: String {
        guard row.rank != nil else { return "\(row.name), not ranked" }
        let place = position.map { "\($0). " } ?? ""
        let outcome = row.outcome.map { $0 == "committed" ? ", committed" : ", admitted" } ?? ""
        let text = "\(place)\(row.name)\(outcome). \(row.summary)."
        guard let chance else { return text }
        return text + (chance.map { " Estimated chance \($0) percent." } ?? " No chance estimate.")
    }
}
