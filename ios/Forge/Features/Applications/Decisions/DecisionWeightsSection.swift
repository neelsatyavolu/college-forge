import SwiftUI

/// "What matters to you": a percentage per priority. Changing one leaves the others alone, and they save once they add up to 100.
struct DecisionWeightsSection: View {
    let priorities: [DecisionPriority]
    let weights: DecisionWeights
    let defaults: DecisionWeights?
    let failed: Bool
    let onChange: (DecisionWeights) -> Void
    @State private var expanded = true
    /// Percentages that don't add up to 100 yet.
    @State private var draft: DecisionWeights?

    private var shown: DecisionWeights { draft ?? weights }

    var body: some View {
        Section {
            DisclosureGroup(isExpanded: $expanded) {
                ForEach(priorities) { row($0) }
                if let defaults, defaults != shown {
                    Button("Reset") {
                        Haptics.selection()
                        edit(defaults)
                    }
                    .font(.forgeSans(.subheadline))
                }
            } label: {
                Text("What matters to you").font(.forgeDisplay(.title3)).foregroundStyle(Theme.ink)
            }
        } footer: {
            if let fix = draft?.toFix {
                Text(fix).foregroundStyle(Theme.danger)
            } else if failed {
                Text("Couldn’t save your priorities. Change one to try again.").foregroundStyle(Theme.danger)
            } else {
                Text("Your offers are scored out of 100 on these and put in order.")
            }
        }
    }

    private func edit(_ next: DecisionWeights) {
        guard next.toFix == nil else { return draft = next }
        draft = nil
        onChange(next)
    }

    private func row(_ priority: DecisionPriority) -> some View {
        let value = Binding(get: { shown[priority.key] ?? 0 }, set: { new in
            if new != shown[priority.key] { edit(shown.setting(priority.key, to: new)) }
        })
        return HStack(spacing: Theme.Spacing.sm) {
            VStack(alignment: .leading, spacing: 2) {
                Text(priority.label).font(.forgeSans(.subheadline).weight(.medium)).foregroundStyle(Theme.ink)
                Text(priority.about).font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
            }
            Spacer(minLength: Theme.Spacing.xs)
            HStack(spacing: 1) {
                TextField("0", value: value, format: .number)
                    .keyboardType(.numberPad)
                    .multilineTextAlignment(.trailing)
                    .frame(width: 34)
                    .accessibilityLabel("\(priority.label), percent")
                Text("%").accessibilityHidden(true)
            }
            .font(.forgeNumber(.subheadline)).foregroundStyle(Theme.ink)
            Stepper(priority.label, value: value, in: 0...100, step: 5).labelsHidden()
        }
    }
}
