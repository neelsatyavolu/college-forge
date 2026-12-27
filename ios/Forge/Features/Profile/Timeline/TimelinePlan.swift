import Foundation

/// One dated row on the Timeline.
struct TimelineEvent: Hashable, Sendable {
    enum Kind: String, Hashable, Sendable {
        case deadline, related, aid, scholarship, task, otherRound = "other-round", milestone, decision

        /// Same day: deadlines first, then milestones, then decisions.
        var order: Int {
            switch self {
            case .deadline: 0
            case .related, .aid, .scholarship: 1
            case .task: 2
            case .otherRound: 3
            case .milestone: 4
            case .decision: 5
            }
        }

        var label: String {
            switch self {
            case .deadline: "Deadline"
            case .related: "Also due"
            case .aid: "Aid form"
            case .scholarship: "Scholarship"
            case .otherRound: "Other round"
            case .milestone: "Milestone"
            case .decision: "Decision"
            case .task: "To-do"
            }
        }
    }

    var date: String
    var kind: Kind
    var title: String
    var sub: String
    /// The deadline chip ("ED", "Aid", "$"…), for school dates.
    var tone: String?
    var slug: String?
    /// The server moved this year's date to the student's cycle.
    var est = false
    var form: TimelineDeadlineKinds.AidForm?
    /// A to-do's own label ("Scholarship", "Letter", "To-do").
    var label: String?
    /// A milestone the student added.
    var mine = false
    var past = false
    /// The tracked application this row opens.
    var appID: String?

    /// The kind column: "Your date" for the student's own milestones, the to-do's label for tasks.
    var kindLabel: String {
        if kind == .milestone && mine { return "Your date" }
        if kind == .task { return label ?? Kind.task.label }
        return kind.label
    }

    /// An aid date names its form unless the plan already does ("FAFSA"); a scholarship's plan says enough.
    var detail: String {
        if kind == .aid, let form, sub.lowercased().range(of: form.form.lowercased()) == nil { return "\(form.form) · \(sub)" }
        return sub
    }
}

/// The application deadline a school's essays aim at.
struct TimelineSchoolDeadline: Hashable, Sendable {
    let date: String
    let plan: String
    /// No round picked yet: the earliest upcoming round.
    let assumed: Bool
}

/// A month of the Dates list. `todayAt` is where the Today line sits among `events` (-1: another month).
struct TimelineMonth: Hashable, Sendable {
    let key: String
    let label: String
    var events: [TimelineEvent]
    var todayAt: Int
}

/// A school still waiting on a round, with the rounds it could pick.
struct TimelineRoundChoice: Hashable, Sendable, Identifiable {
    let slug: String
    let title: String
    let options: [PlanDeadline]
    var id: String { slug }
}

struct TimelineDateList {
    let months: [TimelineMonth]
    let needsRound: [TimelineRoundChoice]
    /// Aid and scholarship rows (upcoming and recent past), in date order.
    let aid: [TimelineEvent]
}

/// Every dated event for the Timeline: each school's chosen-round deadline (other rounds muted), aid and
/// scholarship dates the student wants, milestones, decision dates and the student's own to-dos, by month.
/// Mirrors public/hub/timeline-plan.js.
enum TimelinePlan {
    /// Past dates this many days back stay on the timeline, faded.
    static let pastDays = 45

    /// The tracked application for a list school: by slug, else by name.
    static func app(for college: College, in apps: [TrackedApplication]) -> TrackedApplication? {
        apps.first { matches($0, college) }
    }

    private static func matches(_ app: TrackedApplication, _ college: College) -> Bool {
        if let slug = app.slug, !slug.isEmpty { return slug == college.slug }
        return app.name == college.name
    }

    /// Sent, or past sending: any stage after "working".
    static func isSubmitted(_ app: TrackedApplication?) -> Bool {
        guard let app else { return false }
        return app.stage != .working
    }

    /// The round in "EA · Nov 1", or "" when the student hasn't picked one.
    static func roundLabel(_ college: College) -> String {
        String((college.deadline ?? "").split(separator: "·", omittingEmptySubsequences: false).first ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// The label a college keeps for its chosen round ("EA · Nov 1"), as lib/application-rounds.ts writes it.
    static func roundChoiceLabel(_ deadline: PlanDeadline) -> String {
        "\(deadline.plan) · \(TimelineDates.shortDate(deadline.date))"
    }

    private static func byDate(_ a: PlanDeadline, _ b: PlanDeadline) -> Bool { a.date < b.date }

    /// The chosen round's date, else the tracked application's own deadline, else (assumed) the earliest upcoming round.
    static func schoolDeadline(_ college: College, app: TrackedApplication?, today: String) -> TimelineSchoolDeadline? {
        let rounds = (college.deadlines ?? []).filter { TimelineDates.isDate($0.date) && TimelineDeadlineKinds.isApplicationRound($0.plan) }
        if !roundLabel(college).isEmpty {
            let chosen = UpcomingDeadlines.planDeadlines(for: college)
                .filter { TimelineDates.isDate($0.date) && TimelineDeadlineKinds.isApplicationRound($0.plan) }
            if !chosen.isEmpty {
                let upcoming = stableSorted(chosen.filter { $0.date >= today }, by: byDate)
                let pick = upcoming.first ?? stableSorted(chosen, by: byDate)[chosen.count - 1]
                return TimelineSchoolDeadline(date: pick.date, plan: pick.plan, assumed: false)
            }
        }
        if let app, TimelineDates.isDate(app.deadline) {
            return TimelineSchoolDeadline(date: app.deadline, plan: app.round.rawValue.isEmpty ? "Deadline" : app.round.rawValue, assumed: false)
        }
        guard let next = stableSorted(rounds.filter { $0.date >= today }, by: byDate).first else { return nil }
        return TimelineSchoolDeadline(date: next.date, plan: next.plan, assumed: true)
    }

    static func hasChosenRound(_ college: College, app: TrackedApplication?) -> Bool {
        if !roundLabel(college).isEmpty && UpcomingDeadlines.planDeadlines(for: college).contains(where: { TimelineDates.isDate($0.date) }) { return true }
        return app.map { TimelineDates.isDate($0.deadline) } ?? false
    }

    static func build(workspace: Workspace, apps: [TrackedApplication], extras: TimelineExtras, today: String) -> TimelineDateList {
        var events: [TimelineEvent] = []
        var needsRound: [TimelineRoundChoice] = []
        let colleges = workspace.colleges
        for college in colleges where !college.slug.isEmpty {
            let app = app(for: college, in: apps)
            events += schoolEvents(college, app: app, extras: extras)
            if !hasChosenRound(college, app: app) && !isSubmitted(app) {
                let options = (college.deadlines ?? []).filter { TimelineDates.isDate($0.date) && TimelineDeadlineKinds.isApplicationRound($0.plan) }
                needsRound.append(TimelineRoundChoice(slug: college.slug, title: displayName(college), options: stableSorted(options, by: byDate)))
            }
        }
        for app in apps {
            let college = colleges.first { matches(app, $0) }
            if let event = decisionEvent(app, college: college) { events.append(event) }
            // An application not on the list still has its own deadline.
            if college == nil && !isSubmitted(app) && TimelineDates.isDate(app.deadline) {
                let round = app.round.rawValue
                events.append(TimelineEvent(date: app.deadline, kind: .deadline, title: app.name, sub: round.isEmpty ? "Application deadline" : round,
                                            tone: TimelineDeadlineKinds.toneLabel(round.isEmpty ? "RD" : round), appID: app.id))
            }
        }
        events += ownEvents(workspace: workspace, apps: apps)
        for m in workspace.criticalDates where TimelineDates.isDate(m.date) {
            events.append(TimelineEvent(date: m.date, kind: .milestone, title: m.label, sub: m.detail, mine: m.source == "student"))
        }
        return group(events, needsRound: needsRound, today: today)
    }

    private static func group(_ events: [TimelineEvent], needsRound: [TimelineRoundChoice], today: String) -> TimelineDateList {
        let from = TimelineDates.addDays(today, -pastDays)
        let shown = stableSorted(events.filter { $0.date >= from }.map { e in
            var out = e
            out.past = e.date < today
            return out
        }) { a, b in
            if a.date != b.date { return a.date < b.date }
            if a.kind.order != b.kind.order { return a.kind.order < b.kind.order }
            return TimelineDates.localeOrder(a.title, b.title) == .orderedAscending
        }
        var months: [TimelineMonth] = []
        for e in shown {
            let key = String(e.date.prefix(7))
            if months.last?.key == key { months[months.count - 1].events.append(e) }
            else { months.append(TimelineMonth(key: key, label: TimelineDates.monthLabel(key), events: [e], todayAt: -1)) }
        }
        let todayKey = String(today.prefix(7))
        if !months.contains(where: { $0.key == todayKey }) {
            let at = months.filter { $0.key < todayKey }.count
            months.insert(TimelineMonth(key: todayKey, label: TimelineDates.monthLabel(todayKey), events: [], todayAt: -1), at: at)
        }
        months = months.map { m in
            var out = m
            out.todayAt = m.key == todayKey ? m.events.filter { $0.date < today }.count : -1
            return out
        }
        return TimelineDateList(months: months, needsRound: needsRound, aid: shown.filter { $0.kind == .aid || $0.kind == .scholarship })
    }

    /// One school's dated events. Aid and scholarship dates the student opted out of are left out; the rest get
    /// their own kind, apart from the admission rounds.
    private static func schoolEvents(_ college: College, app: TrackedApplication?, extras: TimelineExtras) -> [TimelineEvent] {
        let name = displayName(college)
        let done = isSubmitted(app)
        // Denied, withdrawn, or the student skips aid at this school: no aid forms to file there.
        let stopped = app.map { $0.stage == .closed || $0.stage == .denied || extras.ignoreAid.contains($0.id) } ?? false
        let all = (college.deadlines ?? []).filter {
            TimelineDates.isDate($0.date) && TimelineDeadlineKinds.shows($0.plan, needAid: extras.needAid, wantsMerit: extras.wantsMerit)
        }
        let picked = roundLabel(college).isEmpty ? [] : UpcomingDeadlines.planDeadlines(for: college)
        var events: [TimelineEvent] = []
        for d in all {
            let inRound = picked.contains(d)
            let aid = TimelineDeadlineKinds.aidKind(d.plan)
            // An aid date counts until a round is picked; after that only the ones that go with that round.
            let kind: TimelineEvent.Kind
            if let aid, inRound || picked.isEmpty { kind = aid == .aid ? .aid : .scholarship }
            else if !inRound { kind = .otherRound }
            else { kind = TimelineDeadlineKinds.isApplicationRound(d.plan) ? .deadline : .related }
            let isAidKind = kind == .aid || kind == .scholarship
            if isAidKind && stopped { continue }
            // Once the application is sent its deadline (and the rounds not taken) leave; materials and aid forms stay.
            if done && (kind == .deadline || kind == .otherRound) { continue }
            events.append(TimelineEvent(date: d.date, kind: kind, title: name, sub: d.plan, tone: TimelineDeadlineKinds.toneLabel(d.plan),
                                        slug: college.slug, est: extras.isProjected(slug: college.slug, deadline: d),
                                        form: isAidKind ? TimelineDeadlineKinds.aidForm(d.plan) : nil, appID: app?.id))
        }
        if !done && picked.isEmpty, let app, TimelineDates.isDate(app.deadline) {
            let round = app.round.rawValue
            events.append(TimelineEvent(date: app.deadline, kind: .deadline, title: name, sub: round.isEmpty ? "Application deadline" : round,
                                        tone: TimelineDeadlineKinds.toneLabel(round.isEmpty ? "RD" : round), slug: college.slug, appID: app.id))
        }
        return events
    }

    /// Open scholarships, recommendation letters, and follow-ups on applications still in play.
    private static func ownEvents(workspace: Workspace, apps: [TrackedApplication]) -> [TimelineEvent] {
        var out: [TimelineEvent] = []
        for s in workspace.scholarships where (s.status == .researching || s.status == .inProgress) && TimelineDates.isDate(s.deadline) {
            out.append(TimelineEvent(date: s.deadline ?? "", kind: .task, title: "Scholarship: \(s.name)", sub: s.amount ?? "", label: "Scholarship"))
        }
        for r in workspace.recommendations where [RecommendationStatus.notAsked, .asked, .inProgress].contains(r.status) && TimelineDates.isDate(r.deadline) {
            let type = r.type.rawValue
            out.append(TimelineEvent(date: r.deadline ?? "", kind: .task, title: "Letter: \(r.name)", sub: type.isEmpty ? "" : "\(type) recommendation", label: "Letter"))
        }
        for app in apps where app.stage != .closed && app.stage != .denied {
            for f in app.followUps where !f.done && TimelineDates.isDate(f.due) {
                out.append(TimelineEvent(date: f.due, kind: .task, title: app.name, sub: f.text, label: "To-do", appID: app.id))
            }
        }
        return out
    }

    private static func decisionEvent(_ app: TrackedApplication, college: College?) -> TimelineEvent? {
        guard let d = app.expectedDecision, TimelineDates.isDate(d.date), app.stage == .working || app.stage == .waiting else { return nil }
        let slug = [college?.slug, app.slug].compactMap { $0 }.first { !$0.isEmpty }
        let named = [college?.short, college?.name].compactMap { $0 }.first { !$0.isEmpty }
        return TimelineEvent(date: d.date, kind: .decision, title: named ?? app.name,
                             sub: d.estimated ? "Decision (estimated from last year)" : "Decision released",
                             slug: slug, appID: app.id)
    }

    static func displayName(_ college: College) -> String {
        !college.short.isEmpty ? college.short : !college.name.isEmpty ? college.name : college.slug
    }

    /// A sort that keeps equal elements in order, like JavaScript's.
    static func stableSorted<T>(_ items: [T], by less: (T, T) -> Bool) -> [T] {
        items.enumerated().sorted { a, b in
            if less(a.element, b.element) { return true }
            if less(b.element, a.element) { return false }
            return a.offset < b.offset
        }.map(\.element)
    }
}
