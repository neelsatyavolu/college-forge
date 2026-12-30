import SwiftUI

/// Five weeks (Mon–Sun) of writing steps and dates from this week: a small grid with a dot per entry, then the
/// same weeks as a list of days. Earlier and Later move five weeks.
struct TimelineCalendarPanel: View {
    static let weeks = 5
    let content: TimelineContent
    @State private var start: String?

    var body: some View {
        let entries = TimelineSteps.calendarEntries(content.plan, months: content.dates.months)
        let home = TimelineDates.mondayOf(content.today)
        let first = start ?? home
        let cells = (0..<(Self.weeks * 7)).map { TimelineDates.addDays(first, $0) }
        let last = cells[cells.count - 1]
        let withEntries = cells.filter { entries[$0] != nil }
        let later = entries.keys.filter { $0 > last }.min()
        Section {
            HStack {
                Button("Earlier", systemImage: "chevron.left") { start = TimelineDates.addDays(first, -7 * Self.weeks) }
                Spacer()
                if first != home { Button("This week") { start = nil }.buttonStyle(.forgeLink) }
                Spacer()
                Button { start = TimelineDates.addDays(first, 7 * Self.weeks) } label: {
                    Label("Later", systemImage: "chevron.right").labelStyle(TrailingIconLabel())
                }
            }
            .buttonStyle(.forgeAction)
            .font(.forge(.subheadline, weight: .semibold))
            CalendarGrid(cells: cells, entries: entries, today: content.today)
        } header: {
            SectionTitle("\(TimelineDates.shortDate(first)) – \(TimelineDates.shortDate(last))\(last.prefix(4) != content.today.prefix(4) ? ", \(last.prefix(4))" : "")")
        } footer: { SectionNote {
            Legend()
        } }
        if withEntries.isEmpty {
            Section { TimelineNote("Nothing planned in these weeks.") }
        }
        ForEach(withEntries, id: \.self) { day in
            Section(header: SectionTitle(TimelineDates.dayHeading(day, today: content.today))) {
                ForEach(Array((entries[day] ?? []).enumerated()), id: \.offset) { _, entry in CalendarEntryRow(entry: entry) }
            }
        }
        if let later {
            Section {
                Button("Next after this: \(TimelineDates.shortDate(later)). Jump there") { start = TimelineDates.mondayOf(later) }.buttonStyle(.forgeLink)
            }
        }
    }
}

private struct TrailingIconLabel: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 4) { configuration.title; configuration.icon }
    }
}

private extension TimelineCalendarEntry {
    var tint: Color {
        switch kind {
        case .step(let step): step.tint
        case .event(let kind): kind.tint
        }
    }
}

private struct CalendarGrid: View {
    let cells: [String]
    let entries: [String: [TimelineCalendarEntry]]
    let today: String

    var body: some View {
        // Plain stacks, not a lazy grid: a lazy grid inside a List row loops on self-sizing.
        VStack(spacing: 6) {
            HStack(spacing: 2) {
                ForEach(Array(["M", "T", "W", "T", "F", "S", "S"].enumerated()), id: \.offset) { _, d in
                    Text(d).font(.forge(.caption2, weight: .semibold)).foregroundStyle(Theme.mute).frame(maxWidth: .infinity)
                }
            }
            ForEach(0..<(cells.count / 7), id: \.self) { row in
                HStack(spacing: 2) {
                    ForEach(cells[(row * 7)..<(row * 7 + 7)], id: \.self) { day in DayCell(day: day, items: entries[day] ?? [], today: today) }
                }
            }
        }
        .padding(.vertical, Theme.Spacing.xxs)
    }
}

private struct DayCell: View {
    let day: String
    let items: [TimelineCalendarEntry]
    let today: String

    var body: some View {
        VStack(spacing: 3) {
            Text(day.hasSuffix("-01") ? TimelineDates.shortDate(day) : String(Int(day.suffix(2)) ?? 0))
                .font(.forge(.caption, weight: day == today ? .semibold : .regular)).monospacedDigit()
                .foregroundStyle(day == today ? Theme.onMark : day < today ? Theme.mute : Theme.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .padding(.horizontal, 4)
                .background(day == today ? Theme.mark : .clear, in: RoundedRectangle(cornerRadius: 4, style: .continuous))
            HStack(spacing: 2) {
                ForEach(Array(items.prefix(3).enumerated()), id: \.offset) { _, e in Circle().fill(e.tint).frame(width: 5, height: 5) }
            }
            .frame(height: 5)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(TimelineDates.shortDate(day)), \(items.isEmpty ? "nothing planned" : TimelineDates.plural(items.count, "item"))")
    }
}

private struct Legend: View {
    var body: some View {
        HStack(spacing: Theme.Spacing.sm) {
            item("Writing step", WritingStep.outline.tint)
            item("Deadline", TimelineEvent.Kind.deadline.tint)
            item("Decision", TimelineEvent.Kind.decision.tint)
            item("Other date", TimelineEvent.Kind.milestone.tint)
        }
        .font(.forge(.caption2))
    }

    private func item(_ text: String, _ color: Color) -> some View {
        HStack(spacing: 4) { Circle().fill(color).frame(width: 6, height: 6); Text(text) }
    }
}

private struct CalendarEntryRow: View {
    @Environment(Router.self) private var router
    let entry: TimelineCalendarEntry

    var body: some View {
        if let id = entry.essayID {
            Button { TimelineLinks(router: router).openEssay(id) } label: { content }.tint(Theme.ink)
        } else if let id = entry.appID {
            Button { TimelineLinks(router: router).openApplication(id) } label: { content }.tint(Theme.ink)
        } else {
            content
        }
    }

    private var content: some View {
        HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.sm) {
            Text(entry.label)
                .font(.forge(.caption, weight: .semibold))
                .foregroundStyle(entry.tint)
                .frame(minWidth: 64, alignment: .leading)
            VStack(alignment: .leading, spacing: 2) {
                Text(entry.title).foregroundStyle(Theme.ink)
                if !entry.sub.isEmpty { Text(entry.sub).font(.forge(.footnote)).foregroundStyle(Theme.mute) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityElement(children: .combine)
    }
}
