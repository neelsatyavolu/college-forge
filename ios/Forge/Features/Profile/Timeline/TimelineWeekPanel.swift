import SwiftUI

/// What the plan shows before there is a school with prompts.
struct NoEssaysToPlan: View {
    @Environment(Router.self) private var router

    var body: some View {
        EmptyStateView(systemImage: "pencil.line", title: "No essays to plan",
                       message: "Add schools to your list, and their prompts will appear on the Essays tab and here.",
                       actionTitle: "Find colleges") { router.selectedTab = .colleges }
            .forgeListControl()
    }
}

/// This week: each outline, draft and final pass on the day it's due, what to start now that's due later, and
/// the next deadline and aid date.
struct TimelineWeekPanel: View {
    let content: TimelineContent
    let select: (TimelineTab) -> Void

    var body: some View {
        let plan = content.plan
        let week = plan.thisWeek
        let rounds = content.dates.needsRound.count
        if rounds > 0 {
            Section {
                Button { select(.rounds) } label: {
                    HStack {
                        Text("**\(TimelineDates.plural(rounds, "school"))** still need\(rounds == 1 ? "s" : "") a round. Until you pick one, the plan aims for the earliest.")
                            .font(.forge(.subheadline))
                            .foregroundStyle(Theme.ink)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Text("Pick rounds").font(.forge(.subheadline, weight: .semibold))
                    }
                }
            }
        }
        if plan.groups.isEmpty {
            NoEssaysToPlan()
        } else {
            let split = TimelineSteps.week(plan, week: week)
            Section {
                if !TimelineSteps.hasWorkThisWeek(plan) {
                    if let starts = plan.startsOn {
                        TimelineNote("Nothing to write yet. Supplement writing starts around **\(TimelineDates.shortDate(starts)), \(String(starts.prefix(4)))**, when schools usually post their prompts. Until then, build your activities and start thinking about your personal statement.")
                    } else {
                        TimelineNote("Nothing to write this week. Every essay on your list is marked final, or has no prompts saved yet.")
                    }
                }
                NextDates(content: content)
            } header: {
                HStack(alignment: .firstTextBaseline) {
                    SectionTitle("This week")
                    Spacer()
                    Text("\(TimelineDates.shortDate(week.start)) – \(TimelineDates.shortDate(week.end))\(week.words > 0 ? " · about \(week.words.formatted()) words" : "")")
                        .font(.forge(.caption, weight: .medium)).monospacedDigit()
                        
                }
            }
            ForEach(split.due) { day in
                Section(header: SectionTitle(TimelineDates.dayHeading(day.date, today: content.today))) {
                    ForEach(day.steps) { TimelineStepRow(step: $0, today: content.today) }
                }
            }
            if !split.ahead.isEmpty {
                Section(header: SectionTitle("Start this week, due later")) {
                    ForEach(split.ahead) { AheadRow(item: $0) }
                }
            }
        }
    }
}

/// "Next deadline" and "Next aid form" lines.
private struct NextDates: View {
    let content: TimelineContent

    var body: some View {
        let today = content.today
        let next = TimelinePlan.stableSorted(content.plan.groups.filter { ($0.deadline?.date ?? "") >= today && $0.deadline != nil }) {
            ($0.deadline?.date ?? "") < ($1.deadline?.date ?? "")
        }.first
        if let next, let deadline = next.deadline {
            LabeledContent("Next deadline") {
                Text("\(next.title) · \(deadline.plan) · \(TimelineDates.shortDate(deadline.date)) (\(TimelineDates.daysLabel(TimelineDates.dayDiff(today, deadline.date))))")
                    .multilineTextAlignment(.trailing)
            }
            .font(.forge(.subheadline))
        }
        if let aid = content.upcomingAid.first {
            let what = aid.kind == .aid ? (aid.form?.form ?? aid.sub) : aid.sub
            LabeledContent(aid.kind == .aid ? "Next aid form" : "Next scholarship date") {
                Text("\(what) for \(aid.title) · \(TimelineDates.shortDate(aid.date)) (\(TimelineDates.daysLabel(TimelineDates.dayDiff(today, aid.date))))")
                    .multilineTextAlignment(.trailing)
            }
            .font(.forge(.subheadline))
        }
    }
}

private struct AheadRow: View {
    @Environment(Router.self) private var router
    let item: TimelineAheadItem

    var body: some View {
        Button { TimelineLinks(router: router).openEssay(item.essayID) } label: {
            HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.sm) {
                TimelineStepChip(step: item.step)
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.label).foregroundStyle(Theme.ink)
                    Text(item.school).font(.forge(.footnote)).foregroundStyle(Theme.mute)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Text("due \(TimelineDates.weekday(item.by)), \(TimelineDates.shortDate(item.by))")
                    .font(.forge(.caption, weight: .medium)).monospacedDigit()
                    .foregroundStyle(Theme.mute)
            }
        }
        .tint(Theme.ink)
        .accessibilityElement(children: .combine)
    }
}
