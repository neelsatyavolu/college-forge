import SwiftUI

extension WritingStep {
    /// Writing steps share one tone; the word says which step it is.
    var tint: Color { Theme.mute }
}

extension TimelineEvent.Kind {
    var tint: Color {
        switch self {
        case .deadline: Theme.bad
        case .decision: Theme.good
        case .aid, .scholarship, .milestone, .task: Theme.warn
        case .related, .otherRound: Theme.mute
        }
    }
}

/// A small step label ("Outline", "Draft", "Final pass").
struct TimelineStepChip: View {
    let step: WritingStep

    var body: some View {
        Text(step.label)
            .font(.forge(.caption, weight: .semibold))
            .foregroundStyle(Theme.body)
            .padding(.horizontal, 7)
            .padding(.vertical, 3)
            .background(Theme.raised, in: RoundedRectangle(cornerRadius: Theme.Radius.logo, style: .continuous))
            .fixedSize()
            .frame(minWidth: 66, alignment: .leading)
    }
}

/// One writing step: chip, essay, school. Opens the essay.
struct TimelineStepRow: View {
    @Environment(Router.self) private var router
    let step: TimelineStep
    let today: String

    var body: some View {
        Button { TimelineLinks(router: router).openEssay(step.essayID) } label: {
            HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.sm) {
                TimelineStepChip(step: step.step)
                VStack(alignment: .leading, spacing: 2) {
                    Text(step.label).foregroundStyle(Theme.ink)
                    Text([step.school, step.limitText].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.forge(.footnote))
                        .foregroundStyle(Theme.mute)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if step.date < today {
                    Text("Overdue").font(.forge(.caption, weight: .semibold)).foregroundStyle(Theme.bad)
                }
            }
        }
        .tint(Theme.ink)
        .accessibilityElement(children: .combine)
    }
}

/// One Timeline date: weekday and date, title, what it is. Opens the application when there is one.
struct TimelineEventRow: View {
    @Environment(Router.self) private var router
    let event: TimelineEvent
    var kindText: String?
    var detailText: String?
    @ScaledMetric(relativeTo: .subheadline) private var dateWidth: CGFloat = 64

    var body: some View {
        if let id = event.appID {
            Button { TimelineLinks(router: router).openApplication(id) } label: { content }
                .tint(Theme.ink)
        } else {
            content
        }
    }

    private var detail: String { detailText ?? event.detail }

    private var content: some View {
        SideBySide(spacing: Theme.Spacing.sm) {
            VStack(alignment: .leading, spacing: 0) {
                Text(TimelineDates.weekday(event.date)).font(.forge(.caption2)).foregroundStyle(Theme.mute)
                Text(TimelineDates.shortDate(event.date))
                    .font(.forge(.subheadline, weight: .semibold)).monospacedDigit()
                    .foregroundStyle(Theme.ink)
                if event.est {
                    Text("est.").font(.forge(.caption2).italic()).foregroundStyle(Theme.warn)
                        .accessibilityLabel("estimated")
                }
            }
            .frame(minWidth: dateWidth, alignment: .leading)
            VStack(alignment: .leading, spacing: 2) {
                Text(event.title).font(.forge(.body, weight: .medium)).foregroundStyle(Theme.ink)
                if !detail.isEmpty {
                    Text(detail).font(.forge(.footnote)).foregroundStyle(Theme.mute)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text(kindText ?? event.kindLabel)
                .font(.forge(.caption, weight: .semibold))
                .foregroundStyle(event.kind == .otherRound ? Theme.mute : event.kind.tint)
                .multilineTextAlignment(.trailing)
        }
        .opacity(event.past || event.kind == .otherRound ? 0.55 : 1)
        .accessibilityElement(children: .combine)
    }
}

/// A plain help paragraph inside a list.
struct TimelineNote: View {
    let text: LocalizedStringKey

    init(_ text: LocalizedStringKey) { self.text = text }

    var body: some View {
        Text(text).font(.forge(.footnote)).foregroundStyle(Theme.mute)
    }
}
