import SwiftUI

/// The week strip (Monday first) with a dot on days that have something, and the next three dates from the
/// chosen day. Mirrors `Week` in public/hub/Today.jsx.
struct TodayWeekSection: View {
    let events: [TodayItem]
    let today: String
    let open: (TodayDestination) -> Void
    @Environment(WorkspaceStore.self) private var store
    @State private var day: String?
    @Namespace private var space

    static let weekdays = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]

    var body: some View {
        let day = day ?? today
        let start = TimelineDates.mondayOf(day)
        let upcoming = TodayPlan.nextEvents(events, from: day)
        Section {
            strip(start: start, selected: day)
            ForEach(upcoming) { event in
                Button { open(event.destination) } label: { agendaRow(event) }
                    .buttonStyle(.plain)
            }
            if upcoming.isEmpty {
                HStack(spacing: Theme.Spacing.xxs) {
                    Text("No upcoming dates.").foregroundStyle(Theme.mute)
                    Button("Open calendar") { open(.timeline(.calendar)) }.buttonStyle(.forgeLink)
                }
                .font(.forge(.subheadline))
            }
            if day != today {
                Button("Back to today") { select(today) }
                    .font(.forge(.subheadline))
                    .buttonStyle(.forgeLink)
            }
        } header: {
            HStack(alignment: .firstTextBaseline) {
                SectionHeader(title: TimelineDates.monthLabel(String(TimelineDates.addDays(start, 3).prefix(7))))
                weekButton(start: start, by: -7)
                weekButton(start: start, by: 7)
            }
        }
    }

    private func select(_ iso: String) {
        withMotion { day = iso }
    }

    private func weekButton(start: String, by days: Int) -> some View {
        Button { select(TimelineDates.addDays(start, days)) } label: {
            Image(systemName: days < 0 ? "chevron.left" : "chevron.right")
                .font(.forge(.subheadline, weight: .semibold))
                .frame(width: 32, height: 32)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .foregroundStyle(Theme.ink)
        .accessibilityLabel(days < 0 ? "Previous week" : "Next week")
    }

    private func strip(start: String, selected: String) -> some View {
        HStack(spacing: 0) {
            ForEach(0..<7, id: \.self) { i in
                let iso = TimelineDates.addDays(start, i)
                let on = iso == selected
                Button { select(iso) } label: {
                    VStack(spacing: 4) {
                        Text(Self.weekdays[i]).font(.forge(.caption2)).foregroundStyle(Theme.mute)
                        Text("\(Int(iso.suffix(2)) ?? 0)")
                            .font(.forge(.body, weight: iso == today ? .semibold : .medium)).monospacedDigit()
                            .foregroundStyle(iso == today ? Theme.onMark : Theme.ink)
                            .frame(minWidth: 30, minHeight: 26)
                            .background(iso == today ? Theme.mark : .clear, in: RoundedRectangle(cornerRadius: 5, style: .continuous))
                        Circle().fill(events.contains { $0.date == iso } ? Theme.ink : .clear)
                            .frame(width: 4, height: 4)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, Theme.Spacing.xs)
                    .background {
                        if on {
                            RoundedRectangle(cornerRadius: Theme.Radius.well, style: .continuous)
                                .fill(Theme.raised)
                                .matchedGeometryEffect(id: "day", in: space)
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(TimelineDates.shortDate(iso))
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .sensoryFeedback(.selection, trigger: selected)
        .forgeListControl()
    }

    private func agendaRow(_ event: TodayItem) -> some View {
        HStack(spacing: Theme.Spacing.sm) {
            Text(TimelineDates.shortDate(event.date))
                .font(.forge(.footnote, weight: .medium)).monospacedDigit()
                .foregroundStyle(Theme.mute)
                .frame(minWidth: 48, alignment: .leading)
            if let id = event.appID, let school = event.school {
                SchoolLogo(name: school, path: store.application(id: id)?.logo, config: store.config, size: 24)
            }
            VStack(alignment: .leading, spacing: 1) {
                Text(event.title).font(.forge(.subheadline, weight: .medium)).foregroundStyle(Theme.ink)
                if event.appID != nil, let school = event.school {
                    Text(school).font(.forge(.footnote)).foregroundStyle(Theme.mute)
                }
            }
            Spacer(minLength: Theme.Spacing.xs)
            Image(systemName: "chevron.right").font(.forge(.footnote, weight: .semibold)).foregroundStyle(Theme.mute)
        }
        .contentShape(Rectangle())
    }
}
