import SwiftUI

/// "What matters to you": a slider per priority, which reorders the offers.
struct DecisionWeightsSection: View {
    let priorities: [DecisionPriority]
    let weights: DecisionWeights
    let defaults: DecisionWeights?
    let failed: Bool
    let onChange: (DecisionWeights) -> Void
    @State private var expanded = true

    var body: some View {
        Section {
            DisclosureGroup(isExpanded: $expanded) {
                ForEach(priorities) { slider($0) }
                if let defaults, defaults != weights {
                    Button("Reset to Forge’s defaults") {
                        Haptics.selection()
                        onChange(defaults)
                    }
                    .font(.forgeSans(.subheadline))
                }
            } label: {
                Text("What matters to you").font(.forgeDisplay(.title3)).foregroundStyle(Theme.ink)
            }
        } footer: {
            if failed {
                Text("Couldn’t save your priorities. Move one to try again.").foregroundStyle(Theme.danger)
            } else {
                Text("Your offers are scored out of 100 on these and put in order.")
            }
        }
    }

    private func slider(_ priority: DecisionPriority) -> some View {
        let value = weights[priority.key] ?? 0
        return VStack(alignment: .leading, spacing: 2) {
            HStack(alignment: .firstTextBaseline) {
                Text(priority.label).font(.forgeSans(.subheadline).weight(.medium)).foregroundStyle(Theme.ink)
                Spacer()
                Text("\(weights.share(priority.key))%").font(.forgeNumber(.subheadline)).foregroundStyle(Theme.ink)
            }
            Text(priority.about).font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
            Slider(value: Binding(
                get: { Double(value) },
                set: { new in
                    let new = Int(new.rounded())
                    if new != value, let next = weights.setting(priority.key, to: new) { onChange(next) }
                }
            ), in: 0...100, step: 5)
            .tint(Theme.accent)
            .accessibilityLabel(priority.label)
            .accessibilityValue("\(weights.share(priority.key)) percent")
        }
    }
}
