import Foundation

extension WritingSchedule {
    private struct PlannedGroup {
        let key: String
        let kind: EssayGroup.Kind
        let title: String
        let order: Int
        let slug: String?
        let deadline: TimelineSchoolDeadline?
        var finishBy: String?
        let items: [Essay]
    }

    private struct Task {
        let group: Int
        let essay: Int
        let step: WritingStep
        let work: Double
        let finishBy: String?
    }

    /// The plan for `today`. `apps` decide which schools are already submitted.
    static func build(_ input: Input, apps: [TrackedApplication], today: String) -> WritingPlan {
        let (groups, firstCommonApp) = plannedGroups(input, apps: apps, today: today)

        // Supplement prompts usually come out around Aug 1 of the application year, so a student whose deadlines
        // are a year or more away starts writing then, not today.
        let earliestDue = earliest(groups.map(\.deadline) + [firstCommonApp])
        let start = earliestDue.map { max(today, seasonStart($0.date)) } ?? today

        var tasks: [Task] = []
        var shaped: [WritingPlanGroup] = []
        for (gi, g) in groups.enumerated() {
            var finished: [(id: String, label: String)] = []
            var essays: [WritingPlanEssay] = []
            for item in g.items {
                let named = EssayLabels.sidebarLabel(item).text
                let label = named.isEmpty ? item.label : named
                if input.status[item.id] == "final" { finished.append((item.id, label)); continue }
                let s = steps(item, text: input.drafts[item.id], status: input.status[item.id])
                for (step, work) in s.steps {
                    tasks.append(Task(group: gi, essay: essays.count, step: step, work: work, finishBy: g.finishBy))
                }
                essays.append(WritingPlanEssay(id: item.id, label: label, limit: item.limit, unit: item.unit, state: s.state))
            }
            shaped.append(WritingPlanGroup(key: g.key, kind: g.kind, title: g.title, slug: g.slug, deadline: g.deadline,
                                           finishBy: g.finishBy, essays: essays, finished: finished))
        }

        let timing = paceTasks(tasks.map { ($0.work, $0.finishBy) }, start: start)
        var weeks: [Int: WritingPlanWeek] = [:]
        var rawWords: [Int: Double] = [:]
        for (i, task) in tasks.enumerated() {
            let span = timing[i]
            let endDay = dayOfEnd(span.end)
            let target = TimelineDates.addDays(start, endDay)
            shaped[task.group].essays[task.essay].targets[task.step] = target
            if let finishBy = task.finishBy, target > finishBy { shaped[task.group].essays[task.essay].behind = true }
            let essay = shaped[task.group].essays[task.essay]
            let first = weekIndexOf(dayOfEnd(span.start + epsilonValue), start: start)
            let last = weekIndexOf(endDay, start: start)
            guard first <= last else { continue }
            for w in first...last {
                let b = boundsOf(w, start: start)
                let share = span.pace * (min(span.end, Double(b.lastDay + 1)) - max(span.start, Double(b.firstDay)))
                if share <= epsilonValue { continue }
                var week = weeks[w] ?? WritingPlanWeek(index: w, start: b.start, end: b.end, words: 0, items: [])
                rawWords[w, default: 0] += share
                if let at = week.items.firstIndex(where: { $0.id == essay.id }) {
                    week.items[at].steps.append((task.step, target))
                } else {
                    week.items.append(WritingPlanWeekItem(id: essay.id, groupKey: groups[task.group].key, school: groups[task.group].title,
                                                          label: essay.label, steps: [(task.step, target)]))
                }
                weeks[w] = week
            }
        }
        let weekList = weeks.keys.sorted().compactMap { key -> WritingPlanWeek? in
            guard var week = weeks[key] else { return nil }
            week.words = Int((rawWords[key] ?? 0).rounded())
            return week
        }
        let later = start > today
        let bounds = boundsOf(0, start: today)
        let thisWeek = !later && weekList.first?.index == 0 ? weekList[0]
            : WritingPlanWeek(index: 0, start: bounds.start, end: bounds.end, words: 0, items: [])
        let peak = timing.reduce(0) { max($0, $1.pace) }
        return WritingPlan(pace: Int((peak * 7).rounded()), groups: shaped, weeks: weekList, thisWeek: thisWeek, startsOn: later ? start : nil)
    }

    /// The groups to plan, earliest finish-by first, and the first Common App deadline.
    private static func plannedGroups(_ input: Input, apps: [TrackedApplication], today: String) -> ([PlannedGroup], TimelineSchoolDeadline?) {
        var groups: [PlannedGroup] = []
        // Every active non-UC school uses the personal statement, with or without supplements of its own, so these
        // are gathered before schools without essays (or opted out of supplements) drop out.
        var commonSchools = 0
        var commonDeadlines: [TimelineSchoolDeadline?] = []
        for (order, g) in essayGroupsFor(input).enumerated() {
            let active = g.kind == .common ? [] : g.colleges.filter { !TimelinePlan.isSubmitted(TimelinePlan.app(for: $0, in: apps)) }
            if g.kind != .common && active.isEmpty { continue }
            let deadline = g.kind == .common ? nil
                : earliest(active.map { TimelinePlan.schoolDeadline($0, app: TimelinePlan.app(for: $0, in: apps), today: today) })
            if g.kind == .school { commonSchools += 1; commonDeadlines.append(deadline) }
            if EssayCatalog.isSkipped(g.key, essaySchools: input.essaySchools) { continue }
            let items = requiredItemsFor(g, input)
            if items.isEmpty { continue }
            groups.append(PlannedGroup(key: g.key, kind: g.kind, title: g.title, order: order,
                                       slug: g.kind == .school ? g.colleges.first?.slug : nil, deadline: deadline,
                                       finishBy: deadline.map { max(today, TimelineDates.addDays($0.date, -bufferDays)) }, items: items))
        }
        // The personal statement is shared by every Common App school, so it's due before the first of them.
        let firstCommonApp = earliest(commonDeadlines)
        if let common = groups.firstIndex(where: { $0.kind == .common }) {
            if commonSchools == 0 { groups.remove(at: common) }
            else if let first = firstCommonApp { groups[common].finishBy = max(today, TimelineDates.addDays(first.date, -commonLeadDays)) }
        }
        let sorted = TimelinePlan.stableSorted(groups) { a, b in
            let x = a.finishBy ?? "9999", y = b.finishBy ?? "9999"
            if x != y { return x < y }
            if a.kind == .common { return b.kind != .common }
            if b.kind == .common { return false }
            return a.order < b.order
        }
        return (sorted, firstCommonApp)
    }
}
