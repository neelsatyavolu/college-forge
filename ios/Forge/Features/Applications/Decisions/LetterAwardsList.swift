import SwiftUI

/// Merit awards the letter names, each one tap from the scholarships list (LetterAwards in
/// public/hub/DecisionLetter.jsx). `collapsed` folds them under "N scholarships in the letter".
struct LetterAwardsList: View {
    let awards: [DecisionAward]
    let collapsed: Bool
    let added: Set<Int>
    let add: (Int) -> Void

    @State private var expanded = false

    var body: some View {
        if collapsed {
            DisclosureGroup(isExpanded: $expanded) { rows } label: {
                Text(Self.foldTitle(awards.count)).font(.forgeSans(.subheadline).weight(.medium)).foregroundStyle(Theme.ink)
            }
            .tint(Theme.accent)
        } else {
            rows
        }
    }

    /// "1 scholarship in the letter" / "3 scholarships in the letter".
    nonisolated static func foldTitle(_ count: Int) -> String {
        (count == 1 ? "1 scholarship" : "\(count) scholarships") + " in the letter"
    }

    private var rows: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.sm) {
            ForEach(Array(awards.enumerated()), id: \.offset) { index, award in
                AwardRow(award: award, added: added.contains(index)) { add(index) }
            }
        }
    }
}

/// A merit award from the letter, one tap from the scholarships list.
private struct AwardRow: View {
    let award: DecisionAward
    let added: Bool
    let add: () -> Void

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.sm) {
            VStack(alignment: .leading, spacing: 2) {
                Text(award.name).font(.forgeSans(.subheadline).weight(.medium)).foregroundStyle(Theme.ink)
                if !award.amountText.isEmpty {
                    Text(award.amountText).font(.forgeSans(.subheadline).monospacedDigit()).foregroundStyle(Theme.success)
                }
            }
            Spacer(minLength: Theme.Spacing.xs)
            if added {
                Label("Added to scholarships", systemImage: "checkmark").font(.forgeSans(.footnote)).foregroundStyle(Theme.muted)
            } else {
                Button("Add to scholarships", action: add).buttonStyle(.bordered).controlSize(.small).tint(Theme.accent)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
