import SwiftUI

/// Months with only the rows the toggles leave, today's line placed among them.
enum TimelineDatesFilter {
    static func visible(_ months: [TimelineMonth], today: String, showPast: Bool, showOther: Bool) -> [TimelineMonth] {
        months.compactMap { m in
            let events = m.events.filter { (showPast || !$0.past) && (showOther || $0.kind != .otherRound) }
            let todayAt = m.todayAt < 0 ? -1 : events.filter { $0.date < today }.count
            guard !events.isEmpty || todayAt >= 0 else { return nil }
            return TimelineMonth(key: m.key, label: m.label, events: events, todayAt: todayAt)
        }
    }
}

/// Every date by month, with a Today line, and toggles for past dates and rounds the student isn't using.
struct TimelineDatesPanel: View {
    let content: TimelineContent
    @State private var showPast = false
    @State private var showOther = false

    var body: some View {
        let months = content.dates.months
        let all = months.flatMap(\.events)
        let pastCount = all.filter(\.past).count
        let otherCount = all.filter { $0.kind == .otherRound && (showPast || !$0.past) }.count
        if !content.hasDates {
            Section { TimelineNote("No dates yet. Add schools to your list and their deadlines will show here.") }
        } else {
            if pastCount > 0 || otherCount > 0 || showOther {
                Section {
                    if pastCount > 0 { Toggle("Show past (\(pastCount))", isOn: $showPast) }
                    if otherCount > 0 || showOther { Toggle("Show other rounds (\(otherCount))", isOn: $showOther) }
                }
            }
            ForEach(TimelineDatesFilter.visible(months, today: content.today, showPast: showPast, showOther: showOther), id: \.key) { month in
                Section(month.label) {
                    ForEach(Array(month.events.enumerated()), id: \.offset) { index, event in
                        if index == month.todayAt { TodayLine(today: content.today) }
                        TimelineEventRow(event: event)
                    }
                    if month.todayAt >= 0 && month.todayAt >= month.events.count { TodayLine(today: content.today) }
                }
            }
        }
    }
}

private struct TodayLine: View {
    let today: String

    var body: some View {
        HStack(spacing: Theme.Spacing.xs) {
            Circle().fill(Theme.coral).frame(width: 8, height: 8)
            Text("Today · \(TimelineDates.weekday(today)) \(TimelineDates.shortDate(today))")
                .font(.forgeNumber(.caption, weight: .semibold))
                .foregroundStyle(Theme.coral)
            Rectangle().fill(Theme.coral.opacity(0.4)).frame(height: 1)
        }
        .accessibilityElement(children: .combine)
    }
}

/// Schools still waiting on a round, each with a picker that saves the round to the list.
struct TimelineRoundsPanel: View {
    let rows: [TimelineRoundChoice]

    var body: some View {
        Section {
            ForEach(rows) { RoundRow(row: $0) }
        } header: {
            Text("Pick a round")
        } footer: {
            Text("Until you pick a round, the timeline shows every round muted and the writing plan aims for the earliest one.")
        }
    }
}

private struct RoundRow: View {
    @Environment(WorkspaceStore.self) private var store
    let row: TimelineRoundChoice
    @State private var choice = 0
    @State private var saving = false
    @State private var error: APIError?

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            Text(row.title).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
            if row.options.isEmpty {
                Text("No deadlines saved. Rebuild deadlines in Settings or ask the copilot.")
                    .font(.forgeSans(.footnote))
                    .foregroundStyle(Theme.muted)
            } else {
                HStack {
                    Picker("Round for \(row.title)", selection: $choice) {
                        ForEach(Array(row.options.enumerated()), id: \.offset) { index, option in
                            Text("\(option.plan) · \(TimelineDates.shortDate(option.date))").tag(index)
                        }
                    }
                    .labelsHidden()
                    .disabled(saving)
                    Spacer()
                    Button(saving ? "Saving…" : "Save") { save() }
                        .buttonStyle(.forgeSecondary)
                        .disabled(saving)
                }
            }
        }
        .errorAlert($error)
    }

    private func save() {
        guard row.options.indices.contains(choice),
              var college = store.workspace.colleges.first(where: { $0.slug == row.slug }) else { return }
        college.deadline = TimelinePlan.roundChoiceLabel(row.options[choice])
        saving = true
        Task {
            defer { saving = false }
            do { try await store.updateCollege(college); Haptics.success() }
            catch { self.error = APIError.wrap(error); Haptics.error() }
        }
    }
}

/// Aid forms and scholarship dates, upcoming only, each group with what its forms are.
struct TimelineAidPanel: View {
    let content: TimelineContent

    var body: some View {
        let upcoming = content.upcomingAid
        let forms = upcoming.filter { $0.kind == .aid }
        let merit = upcoming.filter { $0.kind == .scholarship }
        let used = TimelineDeadlineKinds.aidForms.filter { f in forms.contains { $0.form?.id == f.id } }
        if content.extras.needAid {
            Section {
                ForEach(used, id: \.id) { form in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(form.form).font(.forgeSans(.subheadline).weight(.semibold)).foregroundStyle(Theme.ink)
                        Text(form.note).font(.forgeSans(.footnote)).foregroundStyle(Theme.muted)
                    }
                }
                if forms.isEmpty {
                    TimelineNote("No aid form dates saved for your schools. Check each school's aid page; Letters & aid tracks which forms each one needs.")
                }
                ForEach(Array(forms.enumerated()), id: \.offset) { _, e in AidRow(event: e) }
            } header: {
                Text("Aid forms · \(TimelineDates.plural(forms.count, "date"))")
            }
        }
        if content.extras.wantsMerit {
            Section {
                TimelineNote(LocalizedStringKey(TimelineDeadlineKinds.scholarshipForm.note))
                if merit.isEmpty { TimelineNote("No scholarship dates saved for your schools.") }
                ForEach(Array(merit.enumerated()), id: \.offset) { _, e in AidRow(event: e) }
            } header: {
                Text("Scholarships · \(TimelineDates.plural(merit.count, "date"))")
            }
        }
    }
}

private struct AidRow: View {
    let event: TimelineEvent

    var body: some View {
        // The form goes in the kind column; the plan line only when it says more than the form's name.
        TimelineEventRow(event: event, kindText: event.form?.form, detailText: event.sub == event.form?.form ? "" : event.sub)
    }
}
