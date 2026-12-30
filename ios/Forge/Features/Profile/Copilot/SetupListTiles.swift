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
                    GroupLabel(text: "Early Decision idea")
                    Text(edIdea.school ?? "None for now").font(.forge(.headline, weight: .semibold)).foregroundStyle(Theme.ink)
                    Text(SetupRich.render(edIdea.reason)).font(.forge(.subheadline)).foregroundStyle(Theme.body).tint(Theme.ink)
                }
                .padding(Theme.Spacing.sm)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Theme.plane, in: RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous))
            }
            if let warning, !warning.isEmpty {
                Label(warning, systemImage: "exclamationmark.triangle").font(.forge(.footnote)).foregroundStyle(Theme.warn)
            }
            Text("\(SetupChat.appCount(kept)) applications · \(SetupChat.mix(kept))")
                .font(.forge(.footnote, weight: .medium)).monospacedDigit().foregroundStyle(Theme.mute)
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
                    .forgeField()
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
                    Text(title).font(.forge(.headline, weight: .semibold)).foregroundStyle(Theme.ink)
                    Text("\(SetupChat.appCount(list.filter { !dropped.contains($0.name) }))").font(.forge(.subheadline, weight: .medium)).monospacedDigit().foregroundStyle(Theme.mute)
                }
                Text(hint).font(.forge(.caption)).foregroundStyle(Theme.mute)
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
                Text(school.name).font(.forge(.subheadline, weight: .semibold)).foregroundStyle(Theme.ink).strikethrough(dropped)
                Spacer()
                Button(dropped ? "Keep" : "Drop", action: toggle).font(.forge(.subheadline)).buttonStyle(.forgeLink).disabled(disabled)
            }
            HStack(spacing: 6) {
                Badge(text: SetupChat.tierLabel(school.tier), tone: tierColor)
                if let ai = school.aiTier, ai != school.tier { tag("Forge's data") }
                if let round, !round.isEmpty {
                    Text(round).font(.forge(.caption, weight: .medium)).monospacedDigit().foregroundStyle(Theme.body)
                        .accessibilityLabel("Planned round \(round), confirmed after research")
                }
                if school.current { tag("On your list") }
            }
            if !school.reason.isEmpty {
                Text(SetupRich.render(school.reason)).font(.forge(.footnote)).foregroundStyle(Theme.body).tint(Theme.ink)
            }
            let meta = [school.estChance.map { "Chance \($0)" },
                        school.netPrice.map { "Net \($0)\(school.fitsBudget == "no" ? " · over budget" : "")" }].compactMap { $0 }
            if !meta.isEmpty {
                Text(meta.joined(separator: "  ·  ")).font(.forge(.caption, weight: .medium)).monospacedDigit().foregroundStyle(Theme.mute)
            }
        }
        .padding(Theme.Spacing.sm)
        .background(Theme.plane, in: RoundedRectangle(cornerRadius: Theme.Radius.well, style: .continuous))
        .opacity(dropped ? 0.55 : 1)
    }

    private var tierColor: Color {
        switch school.tier {
        case "reach": Theme.warn
        case "likely": Theme.good
        default: Theme.ink
        }
    }

    private func tag(_ text: String) -> some View {
        Text(text).font(.forge(.caption)).foregroundStyle(Theme.mute)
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
                Text(SetupRich.render(strategy.reasons)).font(.forge(.subheadline)).foregroundStyle(Theme.body).tint(Theme.ink)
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
                        Text(group.round).font(.forge(.subheadline, weight: .semibold)).foregroundStyle(Theme.ink)
                        Text("\(group.schools.count)").font(.forge(.caption, weight: .medium)).monospacedDigit().foregroundStyle(Theme.mute)
                    }
                    ForEach(group.schools, id: \.school) { r in
                        HStack {
                            Text(r.school).font(.forge(.footnote)).foregroundStyle(Theme.body)
                            Spacer(minLength: Theme.Spacing.sm)
                            Text(SetupChat.shortDate(r.deadline)).font(.forge(.caption, weight: .medium)).monospacedDigit().foregroundStyle(Theme.mute)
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
                        .font(.forge(.subheadline)).foregroundStyle(Theme.body)
                    Spacer(minLength: Theme.Spacing.xs)
                    Button(open ? "Hide schools" : "Show schools") { withMotion { open.toggle() } }
                        .font(.forge(.subheadline))
                        .buttonStyle(.forgeLink)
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
                    Text(card.name).font(.forge(.subheadline, weight: .semibold)).foregroundStyle(Theme.ink).lineLimit(2)
                    HStack(spacing: 4) {
                        if ["searching", "reading", "saved"].contains(card.stage) { ProgressView().controlSize(.mini) }
                        if card.stage == "done" { Image(systemName: "checkmark").font(.forge(.caption, weight: .semibold)).foregroundStyle(Theme.good) }
                        Text(SetupChat.stageLabel(card.stage)).font(.forge(.caption)).foregroundStyle(Theme.mute)
                    }
                    Text(SetupChat.cardDetail(card).isEmpty ? " " : SetupChat.cardDetail(card))
                        .font(.forge(.caption2, weight: .medium)).monospacedDigit().foregroundStyle(Theme.mute)
                        .lineLimit(2, reservesSpace: true)
                }
                .frame(maxWidth: .infinity, alignment: .topLeading)
                .padding(Theme.Spacing.sm)
                .background(Theme.plane, in: RoundedRectangle(cornerRadius: Theme.Radius.well, style: .continuous))
                .accessibilityElement(children: .combine)
            }
        }
        .motion(value: cards)
    }
}
