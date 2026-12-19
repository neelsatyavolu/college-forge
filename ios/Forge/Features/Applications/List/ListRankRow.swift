import SwiftUI

/// One school on the ranked list. With chances, the trailing figure is the chance estimate and the
/// line under the name starts with the average rank, like the website.
struct ListRankRow: View {
    let row: RankListResponse.Row
    /// The place to show; nil leaves the column blank.
    let position: Int?
    /// Set in "Rank + chances": the chance estimate, or nil for "—".
    let chance: Int??
    let logo: String?
    let config: AppConfig

    private var withChances: Bool { chance != nil }

    var body: some View {
        HStack(spacing: Theme.Spacing.sm) {
            Text(position.map(String.init) ?? "")
                .font(.forgeNumber(.subheadline, weight: .semibold))
                .foregroundStyle(Theme.muted)
                .frame(width: 24, alignment: .trailing)
            SchoolLogo(name: row.name, path: logo, config: config, size: 36)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: Theme.Spacing.xxs) {
                    Text(row.name).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
                    if let outcome = row.outcome {
                        Text(outcome == "committed" ? "Committed" : "Admitted")
                            .font(.forgeSans(.caption2).weight(.semibold))
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .foregroundStyle(Theme.success)
                            .background(Theme.success.opacity(0.14), in: Capsule())
                    }
                }
                Text(summary).font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
            }
            Spacer(minLength: Theme.Spacing.xs)
            Text(trailing)
                .font(.forgeNumber(.headline, weight: .semibold))
                .foregroundStyle(Theme.ink)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel(accessibilityText)
    }

    private var averageText: String? {
        row.average.map { $0.formatted(.number.precision(.fractionLength(1))) }
    }

    private var summary: String {
        guard withChances, let averageText else { return row.summary }
        return "Avg \(averageText) · \(row.summary)"
    }

    private var trailing: String {
        if let chance { return chance.map { "\($0)%" } ?? "—" }
        return averageText ?? "—"
    }

    private var accessibilityText: String {
        guard let averageText else { return "\(row.name), not ranked" }
        let place = position.map { "\($0). " } ?? ""
        let outcome = row.outcome.map { $0 == "committed" ? ", committed" : ", admitted" } ?? ""
        var text = "\(place)\(row.name)\(outcome). Average rank \(averageText)."
        if let chance {
            text += chance.map { " Estimated chance \($0) percent." } ?? " No chance estimate."
        }
        return "\(text) \(row.detail)"
    }
}
