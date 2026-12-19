import SwiftUI

/// The writing schedule: words per week, then the plan in order (week by week, day by day) or by school.
struct TimelineWritingPanel: View {
    let content: TimelineContent
    @State private var view = "date"

    var body: some View {
        let plan = content.plan
        if plan.groups.isEmpty {
            Section { TimelineNote("No essays to plan. Add schools to your list, and their prompts will appear on the Essays tab and here.") }
        } else {
            Section {
                if let starts = plan.startsOn {
                    TimelineNote("Starts \(TimelineDates.shortDate(starts)), \(String(starts.prefix(4))), when schools usually post supplement prompts; the weeks below are planned from then.")
                }
                TimelineNote("Each essay gets an outline, a draft and a final pass, finished three days before its school's deadline; the personal statement comes a week before your first Common App deadline. Essays go earliest deadline first at the steadiest pace that still makes every deadline. Marking an essay final on the Essays tab takes it off the plan.")
                WeekLoad(weeks: Array(plan.weeks.prefix(8)))
            } header: {
                HStack {
                    Text("Writing schedule")
                    Spacer()
                    Text("\(TimelineDates.plural(plan.weeks.count, "week")) of writing").font(.forgeNumber(.caption)).textCase(nil)
                }
            }
            Section {
                Picker("Show the plan", selection: $view) {
                    Text("In order").tag("date")
                    Text("By school").tag("school")
                }
                .pickerStyle(.segmented)
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets())
            }
            if view == "date" {
                StepsByWeek(plan: plan, today: content.today)
            } else {
                ForEach(plan.groups) { SchoolPlan(group: $0, today: content.today) }
            }
        }
    }
}

/// Words per week as bars, with the schools in each week.
private struct WeekLoad: View {
    let weeks: [WritingPlanWeek]

    var body: some View {
        let most = max(1, weeks.map(\.words).max() ?? 1)
        ForEach(weeks, id: \.start) { week in
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(week.index == 0 ? "This week" : "Week of \(TimelineDates.shortDate(week.start))")
                        .font(.forgeSans(.subheadline).weight(.medium))
                    Spacer()
                    Text("\(week.words.formatted()) words").font(.forgeNumber(.subheadline)).foregroundStyle(Theme.muted)
                }
                Capsule().fill(Theme.accent)
                    .frame(maxWidth: .infinity, minHeight: 6, maxHeight: 6)
                    .scaleEffect(x: max(0.04, CGFloat(week.words) / CGFloat(most)), y: 1, anchor: .leading)
                .accessibilityHidden(true)
                Text(schools(week)).font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
            }
            .accessibilityElement(children: .combine)
        }
    }

    private func schools(_ week: WritingPlanWeek) -> String {
        var seen: [String] = []
        for item in week.items where !seen.contains(item.school) { seen.append(item.school) }
        return seen.joined(separator: " · ")
    }
}

private struct StepsByWeek: View {
    let plan: WritingPlan
    let today: String

    var body: some View {
        let weeks = TimelineSteps.byWeek(plan)
        let thisMonday = TimelineDates.mondayOf(today)
        if weeks.isEmpty {
            Section { TimelineNote("Every essay on your list is marked final, or has no prompts saved yet.") }
        }
        ForEach(weeks) { week in
            Section {
                ForEach(week.days) { day in
                    Text(TimelineDates.dayHeading(day.date, today: today))
                        .font(.forgeNumber(.caption, weight: .semibold))
                        .foregroundStyle(Theme.muted)
                    ForEach(day.steps) { TimelineStepRow(step: $0, today: today) }
                }
            } header: {
                HStack {
                    Text(week.start == thisMonday ? "This week" : "Week of \(TimelineDates.shortDate(week.start))")
                    Spacer()
                    Text([TimelineDates.plural(week.stepCount, "step"), week.words.map { "about \($0.formatted()) words" }].compactMap { $0 }.joined(separator: " · "))
                        .font(.forgeNumber(.caption))
                        .textCase(nil)
                }
            }
        }
    }
}

/// One school's essays with their outline, draft and final-pass dates.
private struct SchoolPlan: View {
    @Environment(Router.self) private var router
    let group: WritingPlanGroup
    let today: String

    var body: some View {
        Section {
            ForEach(group.essays) { essay in
                Button { TimelineLinks(router: router).openEssay(essay.id) } label: { EssayPlanRow(essay: essay, finishBy: group.finishBy ?? today) }
                    .tint(Theme.ink)
            }
            if !group.finished.isEmpty {
                Text("Finished: \(group.finished.map(\.label).joined(separator: ", "))")
                    .font(.forgeSans(.footnote))
                    .foregroundStyle(Theme.success)
            }
        } header: {
            VStack(alignment: .leading, spacing: 2) {
                Text(group.title)
                Text(due).font(.forgeNumber(.caption)).textCase(nil)
            }
        }
    }

    private var due: String {
        let base: String
        if let d = group.deadline {
            base = "\(d.plan) · \(TimelineDates.shortDate(d.date))\(d.assumed ? " (earliest round, not picked yet)" : "")"
        } else if group.kind == .common {
            base = group.finishBy != nil ? "Before your first Common App deadline" : "No Common App deadline saved"
        } else {
            base = "No deadline saved"
        }
        return base + (group.finishBy.map { " · finish by \(TimelineDates.shortDate($0))" } ?? "")
    }
}

private struct EssayPlanRow: View {
    let essay: WritingPlanEssay
    let finishBy: String

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xxs) {
            Text(essay.label).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
            Text("\(essay.limitLabel) · \(essay.stateLabel)").font(.forgeSans(.footnote)).foregroundStyle(Theme.muted)
            ViewThatFits(in: .horizontal) {
                HStack(spacing: Theme.Spacing.sm) { targets }
                VStack(alignment: .leading, spacing: 2) { targets }
            }
            if essay.behind {
                Text("Behind: needs more than the plan's pace to finish by \(TimelineDates.shortDate(finishBy))")
                    .font(.forgeSans(.footnote).weight(.medium))
                    .foregroundStyle(Theme.danger)
            }
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var targets: some View {
        ForEach(WritingStep.allCases, id: \.self) { step in
            let date = essay.targets[step]
            Label {
                Text("\(step.label) \(date.map(TimelineDates.shortDate) ?? "done")").font(.forgeNumber(.caption))
            } icon: {
                Image(systemName: date == nil ? "checkmark.circle.fill" : "circle").foregroundStyle(date == nil ? Theme.success : step.tint)
            }
            .labelStyle(.titleAndIcon)
            .foregroundStyle(date == nil ? Theme.muted : Theme.ink)
        }
    }
}
