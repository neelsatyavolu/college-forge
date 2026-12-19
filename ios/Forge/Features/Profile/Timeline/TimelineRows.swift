import SwiftUI

extension WritingStep {
    var tint: Color {
        switch self {
        case .outline: Theme.teal
        case .draft: Theme.accent
        case .final: Theme.success
        }
    }
}

extension TimelineEvent.Kind {
    var tint: Color {
        switch self {
        case .deadline: Theme.coral
        case .decision: Theme.accent
        case .aid, .scholarship: Theme.amber
        case .milestone, .task: Theme.teal
        case .related, .otherRound: Theme.mutedSoft
        }
    }
}

/// A small colored step label ("Outline", "Draft", "Final pass").
struct TimelineStepChip: View {
    let step: WritingStep

    var body: some View {
        Text(step.label)
            .font(.forgeSans(.caption).weight(.semibold))
            .foregroundStyle(step.tint)
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .background(step.tint.opacity(0.14), in: RoundedRectangle(cornerRadius: Theme.Radius.small))
            .fixedSize()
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
                        .font(.forgeSans(.footnote))
                        .foregroundStyle(Theme.muted)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if step.date < today {
                    Text("Overdue").font(.forgeSans(.caption).weight(.semibold)).foregroundStyle(Theme.danger)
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
        HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.sm) {
            VStack(alignment: .leading, spacing: 0) {
                Text(TimelineDates.weekday(event.date)).font(.forgeSans(.caption2)).foregroundStyle(Theme.muted)
                Text(TimelineDates.shortDate(event.date))
                    .font(.forgeNumber(.subheadline, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                if event.est {
                    Text("est.").font(.forgeSans(.caption2).italic()).foregroundStyle(Theme.amber)
                        .accessibilityLabel("estimated")
                }
            }
            .frame(width: dateWidth, alignment: .leading)
            VStack(alignment: .leading, spacing: 2) {
                Text(event.title).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
                if !detail.isEmpty {
                    Text(detail).font(.forgeSans(.footnote)).foregroundStyle(Theme.muted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text(kindText ?? event.kindLabel)
                .font(.forgeSans(.caption).weight(.semibold))
                .foregroundStyle(event.kind == .otherRound ? Theme.muted : event.kind.tint)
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
        Text(text).font(.forgeSans(.footnote)).foregroundStyle(Theme.muted)
    }
}
