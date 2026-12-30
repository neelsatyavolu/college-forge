import SwiftUI

/// "What you'll need: FAFSA and CSS Profile": the numbered steps from lib/aid-checklist.ts (AidSteps in AidEstimate.jsx).
struct AidStepsSection: View {
    let steps: [AidStep]
    let onAsk: () -> Void

    var body: some View {
        Section {
            ForEach(Array(steps.enumerated()), id: \.element.id) { index, step in
                AidStepRow(number: index + 1, step: step)
            }
            Button(action: onAsk) { Label("Help me fill it out", systemImage: "sparkles") }
        } header: {
            ApplicationsSectionHeader(title: "What you'll need: FAFSA and CSS Profile", count: nil)
        }
    }
}

private struct AidStepRow: View {
    let number: Int
    let step: AidStep

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.sm) {
            Text("\(number)").font(.forge(.subheadline, weight: .medium)).monospacedDigit().foregroundStyle(Theme.mute).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: Theme.Spacing.xs) {
                    Text(step.title).font(.forge(.body, weight: .medium)).foregroundStyle(Theme.ink)
                    if step.done { Badge(text: "Done", tone: Theme.good) }
                }
                Text(step.why).font(.forge(.subheadline)).foregroundStyle(Theme.mute)
                ForEach(step.items, id: \.self) { item in
                    Text("• \(item)").font(.forge(.subheadline)).foregroundStyle(Theme.body)
                }
                ForEach(step.links, id: \.url) { link in
                    if let url = URL(string: link.url) {
                        Link(destination: url) { Label(link.label, systemImage: "arrow.up.right.square") }.font(.forge(.subheadline))
                    }
                }
            }
        }
        .padding(.vertical, 2)
    }
}
