import Foundation

/// Where a Today row opens. Mirrors the hrefs in public/hub/today-plan.js.
enum TodayDestination: Hashable, Sendable {
    /// `#essays/<id>`
    case essay(String)
    /// `#progress/app-<id>`
    case application(String)
    /// `#decisions`
    case decisions
    /// `#progress`
    case applications
    /// `#track` (Recs & aid)
    case recsAndAid
    /// `#timeline/<tab>`
    case timeline(TimelineTab)
    /// `#shortlist`
    case shortlist
}

/// A task in Today's plan, or a dated row in the week's agenda.
struct TodayItem: Hashable, Sendable, Identifiable {
    let key: String
    /// yyyy-mm-dd, or "" for an undated follow-up.
    let date: String
    let title: String
    let destination: TodayDestination
    var appID: String?
    var school: String?
    /// The button label ("Open outline", "Continue draft", "Review").
    var action: String?
    /// Set for an application follow-up (saved on the tracker, not the planner).
    var followUpID: String?
    var done = false
    /// Set for a dated event (not a writing step), so the season line can tell deadlines from decisions.
    var kind: TimelineEvent.Kind?

    var id: String { key }
}

/// One row of the Applications preview.
struct TodayApplicationPreview: Hashable, Sendable, Identifiable {
    let id: String
    let name: String
    let logo: String?
    let round: ApplicationRound
    let deadline: String
    let submitted: Bool
    let statusLabel: String
}

struct TodayApplications: Hashable, Sendable {
    let submitted: Int
    let total: Int
    let preview: [TodayApplicationPreview]
}

/// Today's tasks, the dated agenda and the applications preview. A port of `todayPlan` in
/// public/hub/today-plan.js, built on the same writing schedule and timeline as the Timeline screen.
struct TodayPlan: Hashable, Sendable {
    let tasks: [TodayItem]
    /// Tracked applications still in play (not denied or closed), for adding a task.
    let active: [String]
    let applications: TodayApplications
    let events: [TodayItem]

    struct Step: Hashable, Sendable {
        let date: String
        let step: WritingStep
        let id: String
        let label: String
        let school: String
    }

    static let taskSlots = 3

    /// Every remaining writing step, soonest first (then outline, draft, final; then school).
    static func planSteps(_ schedule: WritingPlan) -> [Step] {
        let steps = schedule.groups.flatMap { group in
            group.essays.flatMap { essay in
                WritingStep.allCases.compactMap { step in
                    essay.targets[step].map { Step(date: $0, step: step, id: essay.id, label: essay.label, school: group.title) }
                }
            }
        }
        return TimelinePlan.stableSorted(steps) { a, b in
            if a.date != b.date { return a.date < b.date }
            if a.step != b.step { return order(a.step) < order(b.step) }
            return TimelineDates.localeOrder(a.school, b.school) == .orderedAscending
        }
    }

    /// The next three agenda rows from `day` on.
    static func nextEvents(_ events: [TodayItem], from day: String) -> [TodayItem] {
        Array(events.filter { $0.date >= day }.prefix(3))
    }

    static func build(workspace: Workspace, apps: [TrackedApplication], extras: TimelineExtras, today: String) -> TodayPlan {
        let schedule = WritingSchedule.build(.init(workspace: workspace, status: extras.essayStatus), apps: apps, today: today)
        let dates = TimelinePlan.build(workspace: workspace, apps: apps, extras: extras, today: today)
        let steps = stepItems(schedule, workspace: workspace, apps: apps)
        let events = eventItems(dates, apps: apps)
        let active = apps.filter { $0.stage != .denied && $0.stage != .closed }
        let followUps = active.flatMap { app in
            app.followUps.filter { !$0.done }.map { f in
                TodayItem(key: "\(app.id)/\(f.id)", date: f.due, title: f.text, destination: .application(app.id),
                          appID: app.id, school: app.name, action: "Review", followUpID: f.id)
            }
        }
        var tasks = pickTasks(steps: steps, followUps: followUps, weekEnd: schedule.thisWeek.end, today: today)
        for i in tasks.indices where tasks[i].followUpID == nil {
            tasks[i].done = workspace.plannerDone[tasks[i].key] == true
        }
        return TodayPlan(tasks: tasks, active: active.map(\.id), applications: summary(apps),
                         events: TimelinePlan.stableSorted(events + steps) { $0.date < $1.date })
    }

    /// One writing step and every outstanding follow-up, then spare slots filled with tomorrow's follow-ups and
    /// this week's writing, one step per essay.
    private static func pickTasks(steps: [TodayItem], followUps: [TodayItem], weekEnd: String, today: String) -> [TodayItem] {
        var tasks: [TodayItem] = []
        if let next = steps.first(where: { $0.date <= weekEnd }) { tasks.append(next) }
        tasks += followUps.filter { $0.date.isEmpty || $0.date <= today }
        let tomorrow = TimelineDates.addDays(today, 1)
        tasks += followUps.filter { $0.date == tomorrow }.prefix(max(0, taskSlots - tasks.count))
        for step in steps {
            if tasks.count >= taskSlots || step.date > weekEnd { break }
            if !tasks.contains(where: { $0.destination == step.destination }) { tasks.append(step) }
        }
        return tasks
    }

    private static func stepItems(_ schedule: WritingPlan, workspace: Workspace, apps: [TrackedApplication]) -> [TodayItem] {
        var byEssay: [String: TrackedApplication] = [:]
        for group in schedule.groups {
            guard let slug = group.slug, let college = workspace.colleges.first(where: { $0.slug == slug }),
                  let app = TimelinePlan.app(for: college, in: apps) else { continue }
            for essay in group.essays { byEssay[essay.id] = app }
        }
        return planSteps(schedule).map { s in
            let app = byEssay[s.id]
            return TodayItem(key: "writing:\(s.step.rawValue):\(s.id)", date: s.date, title: "\(stepTitle(s.step)) · \(s.label)",
                             destination: .essay(s.id), appID: app?.id, school: app?.name ?? s.school, action: stepAction(s.step))
        }
    }

    private static func eventItems(_ dates: TimelineDateList, apps: [TrackedApplication]) -> [TodayItem] {
        let events = dates.months.flatMap(\.events).filter { $0.kind != .otherRound }
        return events.enumerated().map { index, e in
            let app = apps.first { $0.id == e.appID } ?? apps.first { a in
                if let slug = e.slug, !slug.isEmpty, a.slug == slug { return true }
                return a.name == e.title
            }
            let named: String
            switch e.kind {
            case .decision: named = e.sub.contains("estimated") ? "Estimated decision" : "Decision release"
            case .deadline: named = "Application due"
            default: named = !e.sub.isEmpty ? e.sub : e.title
            }
            let title = (app != nil ? named : e.title) + (e.est ? " (est.)" : "")
            return TodayItem(key: "event:\(index):\(e.date)", date: e.date, title: title,
                             destination: destination(e, app: app), appID: app?.id, school: app?.name, kind: e.kind)
        }
    }

    private static func destination(_ e: TimelineEvent, app: TrackedApplication?) -> TodayDestination {
        if e.kind == .decision { return .decisions }
        if let app { return .application(app.id) }
        if e.kind == .task { return e.label == "To-do" ? .applications : .recsAndAid }
        return .timeline(.dates)
    }

    private static func summary(_ apps: [TrackedApplication]) -> TodayApplications {
        let sent = { (a: TrackedApplication) in TimelinePlan.isSubmitted(a) ? 1 : 0 }
        let sorted = TimelinePlan.stableSorted(apps) { a, b in
            if sent(a) != sent(b) { return sent(a) < sent(b) }
            return (a.deadline.isEmpty ? "9999" : a.deadline) < (b.deadline.isEmpty ? "9999" : b.deadline)
        }
        let preview = sorted.prefix(4).map { a in
            TodayApplicationPreview(id: a.id, name: a.name, logo: a.logo, round: a.round, deadline: a.deadline,
                                    submitted: TimelinePlan.isSubmitted(a),
                                    statusLabel: a.decision.state == .hidden ? "Decision posted" : a.statusLabel)
        }
        return TodayApplications(submitted: apps.filter { TimelinePlan.isSubmitted($0) }.count, total: apps.count, preview: preview)
    }

    private static func order(_ step: WritingStep) -> Int { WritingStep.allCases.firstIndex(of: step) ?? 0 }

    private static func stepTitle(_ step: WritingStep) -> String {
        switch step {
        case .outline: "Outline"
        case .draft: "Draft"
        case .final: "Review"
        }
    }

    private static func stepAction(_ step: WritingStep) -> String {
        switch step {
        case .outline: "Open outline"
        case .draft: "Continue draft"
        case .final: "Review"
        }
    }
}
