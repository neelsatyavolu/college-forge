import SwiftUI

/// One school on the board: fit, a bar per priority and the cost, with everything else behind Details.
struct DecisionBoardSchoolRow: View {
    let school: DecisionBoardResponse.School
    let priorities: [DecisionPriority]
    let config: AppConfig
    let onEditAid: () -> Void
    @State private var expanded = false

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.sm) {
            header
            if let fit = school.fit {
                VStack(spacing: 6) {
                    ForEach(priorities) { DecisionFitBar(label: $0.label, value: fit.part($0.key)) }
                }
            }
            if school.pickable || school.cost != nil {
                Text(school.costText).font(.forgeSans(.footnote).monospacedDigit()).foregroundStyle(Theme.body)
            }
        }
        .padding(.vertical, Theme.Spacing.xxs)
        DisclosureGroup(isExpanded: $expanded) {
            details
            if school.pickable {
                Button(school.aidOffer == nil ? "Add aid offer" : "Edit aid offer", action: onEditAid)
                    .font(.forgeSans(.subheadline).weight(.medium))
            }
            NavigationLink("Open application", value: ApplicationRoute(id: school.id)).font(.forgeSans(.subheadline))
        } label: {
            Text("Details").font(.forgeSans(.subheadline)).foregroundStyle(Theme.muted)
        }
        .accessibilityHint("Advantages, disadvantages and notes for \(school.name)")
    }

    private var header: some View {
        HStack(spacing: Theme.Spacing.sm) {
            SchoolLogo(name: school.name, path: school.logo, config: config, size: 36, bleedsFilledTiles: true)
            VStack(alignment: .leading, spacing: 2) {
                Text(school.name).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
                Text("\(school.standingLabel) · \(school.average == nil ? "Not ranked" : "Forge rank \(school.rankText)")")
                    .font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
            }
            Spacer(minLength: Theme.Spacing.xs)
            if let fit = school.fit {
                VStack(alignment: .trailing, spacing: 0) {
                    Text(fit.score.formatted(.number.precision(.fractionLength(0))))
                        .font(.forgeNumber(.title3, weight: .semibold)).foregroundStyle(Theme.ink)
                    Text("fit").font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var details: some View {
        VStack(alignment: .leading, spacing: 4) {
            line(school.rankSummary, Theme.body)
            if !school.careerCovered { line("Forge has no ranking data for this school. That says nothing about the school.") }
            ForEach(school.pros, id: \.self) { line("+ \($0)", Theme.body) }
            ForEach(school.cons, id: \.self) { line("− \($0)") }
            if !school.switch.isEmpty {
                line("Switching: " + school.switch.map { "\($0.major) \($0.label)" }.joined(separator: " · "))
            }
            if let offer = school.aidOffer?.boardDetails { line(offer) }
            if !school.awards.isEmpty {
                line("Awards: " + school.awards.map { $0.amount.isEmpty ? $0.name : "\($0.name) (\($0.amount))" }.joined(separator: ", "))
            }
            if !school.notes.isEmpty { line("Your notes: \(school.notes)", Theme.body) }
            if !school.decisionNote.isEmpty { line(school.decisionNote, Theme.body) }
        }
    }

    private func line(_ text: String, _ color: Color = Theme.muted) -> some View {
        Text(text).font(.forgeSans(.footnote)).foregroundStyle(color)
    }
}

/// How an offer does on one priority, 0 to 100.
private struct DecisionFitBar: View {
    let label: String
    let value: Double?
    @ScaledMetric(relativeTo: .caption) private var labelWidth: CGFloat = 112
    @ScaledMetric(relativeTo: .caption) private var valueWidth: CGFloat = 48

    var body: some View {
        HStack(spacing: Theme.Spacing.xs) {
            Text(label).font(.forgeSans(.caption)).foregroundStyle(Theme.muted).frame(width: labelWidth, alignment: .leading)
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(Theme.fill)
                    if let value { Capsule().fill(Theme.accent).frame(width: geo.size.width * min(1, max(0, value / 100))) }
                }
            }
            .frame(height: 5)
            Text(value.map { "\(Int($0.rounded()))" } ?? "no data")
                .font(value == nil ? .forgeSans(.caption) : .forgeNumber(.caption))
                .foregroundStyle(value == nil ? Theme.muted : Theme.body)
                .frame(width: valueWidth, alignment: .trailing)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(label): \(value.map { "\(Int($0.rounded())) of 100" } ?? "no data")")
    }
}
