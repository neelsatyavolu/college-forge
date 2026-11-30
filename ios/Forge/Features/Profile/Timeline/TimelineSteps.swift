import Foundation

/// One dated writing step: outline, draft or final pass of one essay.
struct TimelineStep: Hashable, Sendable, Identifiable {
    let date: String
    let step: WritingStep
    let essayID: String
    let label: String
    let school: String
    let limit: Int
    let unit: String
    let behind: Bool

    var id: String { essayID + "|" + step.rawValue }
    var limitText: String {
        limit > 0 ? "\(limit) \(unit.range(of: "character", options: .caseInsensitive) != nil ? "characters" : "words")" : ""
    }
}

/// A day with the steps due on it.
struct TimelineStepDay: Hashable, Sendable, Identifiable {
    let date: String
    var steps: [TimelineStep]
    var id: String { date }
}

/// A Mon–Sun week of steps, with the plan's word estimate for it.
struct TimelineStepWeek: Hashable, Sendable, Identifiable {
    let start: String
    var days: [TimelineStepDay]
    var words: Int?
    var id: String { start }
    var stepCount: Int { days.reduce(0) { $0 + $1.steps.count } }
}

/// An essay to get going on this week whose next step is due after the week.
struct TimelineAheadItem: Hashable, Sendable, Identifiable {
    let essayID: String
    let label: String
    let school: String
    let step: WritingStep
    let by: String
    var id: String { essayID }
}

/// One entry on a calendar day: a writing step or a Timeline date.
struct TimelineCalendarEntry: Hashable, Sendable {
    enum Kind: Hashable, Sendable { case step(WritingStep), event(TimelineEvent.Kind) }
    let kind: Kind
    let title: String
    let sub: String
    var essayID: String?
    var appID: String?

    var label: String {
        switch kind {
        case .step(let step): step.label
        case .event(let kind): kind.label
        }
    }
}

/// Day-by-day views of the writing plan. Mirrors public/hub/TimelineViews.jsx (`planSteps`, `WeekSteps`,
/// `StepsByWeek`, `calendarEntries`).
enum TimelineSteps {
    private static func order(_ step: WritingStep) -> Int { WritingStep.allCases.firstIndex(of: step) ?? 0 }

    /// Every remaining step, soonest first.
    static func planSteps(_ plan: WritingPlan) -> [TimelineStep] {
        let steps = plan.groups.flatMap { g in
            g.essays.flatMap { e in
                WritingStep.allCases.compactMap { s in
                    e.targets[s].map { TimelineStep(date: $0, step: s, essayID: e.id, label: e.label, school: g.title,
                                                    limit: e.limit, unit: e.unit, behind: e.behind) }
                }
            }
        }
        return TimelinePlan.stableSorted(steps) { a, b in
            if a.date != b.date { return a.date < b.date }
            if a.step != b.step { return order(a.step) < order(b.step) }
            return TimelineDates.localeOrder(a.school, b.school) == .orderedAscending
        }
    }

    static func days(_ steps: [TimelineStep]) -> [TimelineStepDay] {
        var out: [TimelineStepDay] = []
        for s in steps {
            if out.last?.date == s.date { out[out.count - 1].steps.append(s) } else { out.append(TimelineStepDay(date: s.date, steps: [s])) }
        }
        return out
    }

    /// This week: the steps due by the week's end, by day, then what to start now that's due later.
    static func week(_ plan: WritingPlan, week: WritingPlanWeek) -> (due: [TimelineStepDay], ahead: [TimelineAheadItem]) {
        let due = planSteps(plan).filter { $0.date <= week.end }
        let dueKeys = Set(due.map(\.id))
        let ahead = week.items.compactMap { item -> TimelineAheadItem? in
            guard let next = item.steps.first(where: { !dueKeys.contains(item.id + "|" + $0.step.rawValue) }) else { return nil }
            return TimelineAheadItem(essayID: item.id, label: item.label, school: item.school, step: next.step, by: next.by)
        }
        return (days(due), TimelinePlan.stableSorted(ahead) { $0.by < $1.by })
    }

    /// Whether This week has anything to show.
    static func hasWorkThisWeek(_ plan: WritingPlan) -> Bool {
        !plan.thisWeek.items.isEmpty || planSteps(plan).contains { $0.date <= plan.thisWeek.end }
    }

    /// The whole plan in order, one block per Mon–Sun week.
    static func byWeek(_ plan: WritingPlan) -> [TimelineStepWeek] {
        let words = Dictionary(plan.weeks.map { ($0.start, $0.words) }, uniquingKeysWith: { a, _ in a })
        var weeks: [(start: String, steps: [TimelineStep])] = []
        for s in planSteps(plan) {
            let start = TimelineDates.mondayOf(s.date)
            if weeks.last?.start == start { weeks[weeks.count - 1].steps.append(s) } else { weeks.append((start, [s])) }
        }
        return weeks.map { w in
            let n = words[w.start] ?? 0
            return TimelineStepWeek(start: w.start, days: days(w.steps), words: n > 0 ? n : nil)
        }
    }

    /// Calendar entries by day: writing steps plus the Timeline's own dates (not the rounds the student isn't using).
    static func calendarEntries(_ plan: WritingPlan, months: [TimelineMonth]) -> [String: [TimelineCalendarEntry]] {
        var by: [String: [TimelineCalendarEntry]] = [:]
        for s in planSteps(plan) {
            by[s.date, default: []].append(TimelineCalendarEntry(kind: .step(s.step), title: s.school, sub: s.label, essayID: s.essayID))
        }
        for e in months.flatMap(\.events) where e.kind != .otherRound {
            by[e.date, default: []].append(TimelineCalendarEntry(kind: .event(e.kind), title: e.title, sub: e.sub.isEmpty ? e.kind.label : e.sub,
                                                                 appID: e.appID))
        }
        return by
    }
}
