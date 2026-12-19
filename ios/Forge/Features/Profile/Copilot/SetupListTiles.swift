import SwiftUI

/// The draft list: drop or keep each school, then research the kept ones or ask for changes.
struct SetupListTiles: View {
    let schools: [InterviewSchool]
    let edIdea: InterviewEdIdea?
    let warning: String?
    /// School name → planned round, from the saved draft (`UiSchool.round`).
    var rounds: [String: String] = [:]
    let disabled: Bool
    let approve: (_ keep: [String], _ drop: [String]) -> Void
    let revise: (_ note: String, _ dropped: [String]) -> Void
    @State private var dropped: [String] = []
    @State private var note = ""

    private var kept: [InterviewSchool] { schools.filter { !dropped.contains($0.name) } }

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.md) {
            if let edIdea {
                VStack(alignment: .leading, spacing: 4) {
                    Eyebrow(text: "Early Decision idea")
                    Text(edIdea.school ?? "None for now").font(.forgeSans(.headline, weight: .semibold)).foregroundStyle(Theme.ink)
                    Text(SetupRich.render(edIdea.reason)).font(.forgeSans(.subheadline)).foregroundStyle(Theme.body).tint(Theme.accent)
                }
                .padding(Theme.Spacing.sm)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Theme.accentSoft, in: RoundedRectangle(cornerRadius: Theme.Radius.large, style: .continuous))
            }
            if let warning, !warning.isEmpty {
                Label(warning, systemImage: "exclamationmark.triangle").font(.forgeSans(.footnote)).foregroundStyle(Theme.amber)
            }
            Text("\(SetupChat.appCount(kept)) applications · \(SetupChat.mix(kept))")
                .font(.forgeNumber(.footnote)).foregroundStyle(Theme.muted)
            group("Write supplements", hint: "Essays for each school (all UC campuses share one set)", schools.filter { $0.supplements != "no" })
            group("No supplements", hint: "Common App or school application only", schools.filter { $0.supplements == "no" })
            PrimaryButton(title: "Research these \(kept.count)") {
                Haptics.tap()
                approve(kept.map(\.name), schools.filter { $0.current && dropped.contains($0.name) }.map(\.name))
            }
            .disabled(disabled || kept.isEmpty)
            HStack(spacing: Theme.Spacing.xs) {
                TextField("Or ask for changes, e.g. more schools on the East Coast", text: $note, axis: .vertical)
                    .lineLimit(1...4)
                    .textFieldStyle(.roundedBorder)
                Button("Ask") {
                    revise(note.trimmingCharacters(in: .whitespacesAndNewlines), dropped)
                    note = ""
                }
                .buttonStyle(.forgeSecondary)
                .fixedSize()
                .disabled(disabled || note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }
    }

    @ViewBuilder
    private func group(_ title: String, hint: String, _ list: [InterviewSchool]) -> some View {
        if !list.isEmpty {
            VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                HStack(alignment: .firstTextBaseline) {
                    Text(title).font(.forgeSans(.headline, weight: .semibold)).foregroundStyle(Theme.ink)
                    Text("\(SetupChat.appCount(list.filter { !dropped.contains($0.name) }))").font(.forgeNumber(.subheadline)).foregroundStyle(Theme.muted)
                }
                Text(hint).font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
                ForEach(SetupChat.sortedByTier(list), id: \.name) { s in
                    SetupSchoolCard(school: s, round: rounds[s.name], dropped: dropped.contains(s.name), disabled: disabled) {
                        Haptics.selection()
                        if dropped.contains(s.name) { dropped.removeAll { $0 == s.name } } else { dropped.append(s.name) }
                    }
                }
            }
        }
    }
}

private struct SetupSchoolCard: View {
    let school: InterviewSchool
    let round: String?
    let dropped: Bool
    let disabled: Bool
    let toggle: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text(school.name).font(.forgeSans(.subheadline).weight(.semibold)).foregroundStyle(Theme.ink).strikethrough(dropped)
                Spacer()
                Button(dropped ? "Keep" : "Drop", action: toggle).font(.forgeSans(.subheadline)).disabled(disabled)
            }
            HStack(spacing: 6) {
                Text(SetupChat.tierLabel(school.tier))
                    .font(.forgeSans(.caption).weight(.semibold))
                    .padding(.horizontal, 8).padding(.vertical, 2)
                    .background(tierColor.opacity(0.15), in: Capsule())
                    .foregroundStyle(tierColor)
                if let ai = school.aiTier, ai != school.tier { tag("Forge's data") }
                if let round, !round.isEmpty {
                    Text(round).font(.forgeNumber(.caption)).foregroundStyle(Theme.body)
                        .accessibilityLabel("Planned round \(round), confirmed after research")
                }
                if school.current { tag("On your list") }
            }
            if !school.reason.isEmpty {
                Text(SetupRich.render(school.reason)).font(.forgeSans(.footnote)).foregroundStyle(Theme.body).tint(Theme.accent)
            }
            let meta = [school.estChance.map { "Chance \($0)" },
                        school.netPrice.map { "Net \($0)\(school.fitsBudget == "no" ? " · over budget" : "")" }].compactMap { $0 }
            if !meta.isEmpty {
                Text(meta.joined(separator: "  ·  ")).font(.forgeNumber(.caption)).foregroundStyle(Theme.muted)
            }
        }
        .padding(Theme.Spacing.sm)
        .background(Theme.card, in: RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous).strokeBorder(Theme.hairline, lineWidth: 0.5))
        .opacity(dropped ? 0.55 : 1)
    }

    private var tierColor: Color {
        switch school.tier {
        case "reach": Theme.coral
        case "likely": Theme.teal
        default: Theme.amber
        }
    }

    private func tag(_ text: String) -> some View {
        Text(text).font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
    }
}

/// The AI's Early Decision / Early Action recommendation.
struct SetupStrategyTiles: View {
    let strategy: InterviewStrategy
    /// Every school's recommended round (`UiStrategy.rounds`).
    var rounds: [SetupRound] = []
    let disabled: Bool
    let confirm: () -> Void
    let change: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.sm) {
            VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                LabeledValueRow(label: "Early Decision", value: strategy.ed ?? "None")
                LabeledValueRow(label: "Early Action", value: strategy.ea.isEmpty ? "None" : strategy.ea.joined(separator: ", "))
            }
            .forgeCard(padding: Theme.Spacing.sm)
            if !rounds.isEmpty { SetupRoundList(rounds: rounds) }
            if !strategy.reasons.isEmpty {
                Text(SetupRich.render(strategy.reasons)).font(.forgeSans(.subheadline)).foregroundStyle(Theme.body).tint(Theme.accent)
            }
            HStack(spacing: Theme.Spacing.xs) {
                SetupTile(label: "Sounds right", hint: "Save these rounds and build my timeline", action: confirm)
                SetupTile(label: "Change something", hint: "Tell the AI what you'd do differently", action: change)
            }
            .disabled(disabled)
        }
    }
}

/// Every school's recommended round, grouped by round and ordered by deadline.
struct SetupRoundList: View {
    let rounds: [SetupRound]

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.sm) {
            ForEach(SetupChat.roundGroups(rounds), id: \.round) { group in
                VStack(alignment: .leading, spacing: 4) {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text(group.round).font(.forgeSans(.subheadline).weight(.semibold)).foregroundStyle(Theme.ink)
                        Text("\(group.schools.count)").font(.forgeNumber(.caption)).foregroundStyle(Theme.muted)
                    }
                    ForEach(group.schools, id: \.school) { r in
                        HStack {
                            Text(r.school).font(.forgeSans(.footnote)).foregroundStyle(Theme.body)
                            Spacer(minLength: Theme.Spacing.sm)
                            Text(SetupChat.shortDate(r.deadline)).font(.forgeNumber(.caption)).foregroundStyle(Theme.muted)
                        }
                    }
                }
            }
        }
        .forgeCard(padding: Theme.Spacing.sm)
    }
}

/// Each school's research progress while the AI works through the list. Once research is done, a one-line
/// summary that opens to the cards.
struct SetupResearchBoard: View {
    let cards: [SetupResearchCard]
    var done = false
    @State private var open = false

    var body: some View {
        if done {
            VStack(alignment: .leading, spacing: Theme.Spacing.sm) {
                HStack(alignment: .firstTextBaseline) {
                    Text("**Research done:** \(SetupChat.researchSummary(cards))")
                        .font(.forgeSans(.subheadline)).foregroundStyle(Theme.body)
                    Spacer(minLength: Theme.Spacing.xs)
                    Button(open ? "Hide schools" : "Show schools") { withAnimation { open.toggle() } }
                        .font(.forgeSans(.subheadline))
                        .accessibilityValue(open ? "Expanded" : "Collapsed")
                }
                if open { grid }
            }
        } else {
            grid
        }
    }

    private var grid: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: Theme.Spacing.xs)], spacing: Theme.Spacing.xs) {
            ForEach(cards) { card in
                VStack(alignment: .leading, spacing: 4) {
                    Text(card.name).font(.forgeSans(.subheadline).weight(.semibold)).foregroundStyle(Theme.ink).lineLimit(2)
                    HStack(spacing: 4) {
                        if ["searching", "reading", "saved"].contains(card.stage) { ProgressView().controlSize(.mini) }
                        if card.stage == "done" { Image(systemName: "checkmark.seal.fill").foregroundStyle(Theme.success) }
                        Text(SetupChat.stageLabel(card.stage)).font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
                    }
                    Text(SetupChat.cardDetail(card).isEmpty ? " " : SetupChat.cardDetail(card))
                        .font(.forgeNumber(.caption2)).foregroundStyle(Theme.mutedSoft)
                        .lineLimit(2, reservesSpace: true)
                }
                .frame(maxWidth: .infinity, alignment: .topLeading)
                .padding(Theme.Spacing.sm)
                .background(Theme.card, in: RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous).strokeBorder(Theme.hairline, lineWidth: 0.5))
                .accessibilityElement(children: .combine)
            }
        }
        .animation(.snappy, value: cards)
    }
}
