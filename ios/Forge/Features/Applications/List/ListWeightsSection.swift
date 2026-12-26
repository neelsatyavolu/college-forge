import SwiftUI

/// How much each ranking counts in the Ranked list, 0 to 100 (lib/career-settings.ts ListWeights). Only the ratio matters.
struct ListWeights: Codable, Sendable, Equatable {
    var usn: Double
    var forbes: Double
    var career: Double

    static let equal = ListWeights(usn: 50, forbes: 50, career: 50)

    var total: Double { usn + forbes + career }
    var isEqual: Bool { usn == forbes && forbes == career }

    /// A weight's share of the total, as a whole percent.
    func percent(_ key: KeyPath<ListWeights, Double>) -> Int {
        total > 0 ? Int((100 * self[keyPath: key] / total).rounded()) : 0
    }

    /// These weights with one changed; nil when that would leave every ranking at 0.
    func setting(_ key: WritableKeyPath<ListWeights, Double>, to value: Double) -> ListWeights? {
        var next = self
        next[keyPath: key] = value
        return next.total > 0 ? next : nil
    }
}

/// The sliders under "Weights" on the Ranked list.
struct ListWeightsSection: View {
    let weights: ListWeights
    let failed: Bool
    let onChange: (ListWeights) -> Void
    @State private var expanded = false

    var body: some View {
        Section {
            DisclosureGroup(isExpanded: $expanded) {
                slider("U.S. News", \.usn)
                slider("Forbes", \.forbes)
                slider("Career ranking", \.career)
                if !weights.isEqual {
                    Button("Reset to equal") {
                        Haptics.selection()
                        onChange(.equal)
                    }
                    .font(.forgeSans(.subheadline))
                }
            } label: {
                HStack {
                    Text("Weights").font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
                    Spacer()
                    Text(weights.isEqual ? "All equal" : "Custom").font(.forgeSans(.subheadline)).foregroundStyle(Theme.muted)
                }
            }
        } footer: {
            if failed {
                Text("Couldn’t save your weights. Change one to try again.").foregroundStyle(Theme.danger)
            } else if expanded {
                Text("At 0 a ranking is left out.")
            }
        }
    }

    private func slider(_ title: String, _ key: WritableKeyPath<ListWeights, Double>) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack {
                Text(title).font(.forgeSans(.subheadline).weight(.medium))
                Spacer()
                Text("\(weights.percent(key))%").font(.forgeNumber(.subheadline)).foregroundStyle(Theme.ink)
            }
            .accessibilityHidden(true)
            Slider(value: Binding(
                get: { weights[keyPath: key] },
                set: { value in
                    if value != weights[keyPath: key], let next = weights.setting(key, to: value) { onChange(next) }
                }
            ), in: 0...100, step: 5)
            .tint(Theme.accent)
            .accessibilityLabel(title)
            .accessibilityValue("\(weights.percent(key)) percent of the average")
        }
    }
}
