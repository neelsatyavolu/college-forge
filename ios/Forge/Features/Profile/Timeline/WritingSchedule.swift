import Foundation

enum WritingStep: String, CaseIterable, Hashable, Sendable {
    case outline, draft, final

    var label: String {
        switch self {
        case .outline: "Outline"
        case .draft: "Draft"
        case .final: "Final pass"
        }
    }
}

struct WritingPlanEssay: Hashable, Sendable, Identifiable {
    enum State: String, Hashable, Sendable { case notStarted = "not_started", draft }

    let id: String
    let label: String
    let limit: Int
    let unit: String
    var state: State
    /// The day each remaining step should be done by; a missing step is already done.
    var targets: [WritingStep: String] = [:]
    /// Some step can't make the school's finish-by date at the plan's pace.
    var behind = false

    var limitLabel: String { "\(limit) \(unit.range(of: "character", options: .caseInsensitive) != nil ? "characters" : "words")" }
    var stateLabel: String { state == .draft ? "Drafting" : "Not started" }
}

struct WritingPlanGroup: Hashable, Sendable, Identifiable {
    let key: String
    let kind: EssayGroup.Kind
    let title: String
    let slug: String?
    let deadline: TimelineSchoolDeadline?
    let finishBy: String?
    var essays: [WritingPlanEssay]
    var finished: [(id: String, label: String)]

    var id: String { key }

    static func == (a: Self, b: Self) -> Bool {
        a.key == b.key && a.kind == b.kind && a.title == b.title && a.slug == b.slug && a.deadline == b.deadline
            && a.finishBy == b.finishBy && a.essays == b.essays && a.finished.map(\.id) == b.finished.map(\.id)
    }

    func hash(into hasher: inout Hasher) { hasher.combine(key) }
}

struct WritingPlanWeekItem: Hashable, Sendable, Identifiable {
    let id: String
    let groupKey: String
    let school: String
    let label: String
    var steps: [(step: WritingStep, by: String)]

    static func == (a: Self, b: Self) -> Bool {
        a.id == b.id && a.school == b.school && a.steps.map(\.step) == b.steps.map(\.step) && a.steps.map(\.by) == b.steps.map(\.by)
    }

    func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

struct WritingPlanWeek: Hashable, Sendable {
    let index: Int
    let start: String
    let end: String
    /// Words of writing planned in this week, rounded.
    var words: Int
    var items: [WritingPlanWeekItem]
}

/// The writing schedule: when to outline, draft and finish every essay still to write.
struct WritingPlan: Hashable, Sendable {
    /// The busiest pace, in words a week.
    let pace: Int
    /// Earliest finish-by first.
    let groups: [WritingPlanGroup]
    /// From the first week with writing on.
    let weeks: [WritingPlanWeek]
    let thisWeek: WritingPlanWeek
    /// When writing starts, if that's after today (prompts usually come out around Aug 1 of the application year).
    let startsOn: String?
}

/// Target dates to outline, draft and finish every essay, working back from each school's deadline at one
/// steady pace. Mirrors public/hub/writing-schedule.js:
/// - The essays are the ones the Essays tab counts: required prompts and the picks of choose-N sets, without hidden
///   essays or schools the student isn't writing for. Final essays drop out, and so do schools whose every
///   application is submitted.
/// - Each school's essays finish `bufferDays` before its deadline; the personal statement `commonLeadDays` before the
///   first Common App deadline, first on ties.
/// - Work is in words (a character limit is limit / 6). An essay not started needs an outline (15%), a draft (55%,
///   less what's written) and a final pass (30%).
/// - Earliest-due first, at the lowest steady pace (`minDailyWords`…`maxDailyWords`) that meets the tightest
///   finish-by date, then the same for what's left. Steps that can't finish in time are marked behind.
enum WritingSchedule {
    static let bufferDays = 3
    static let commonLeadDays = 7
    static let minDailyWords = 50.0
    static let maxDailyWords = 750.0
    private static let shares: [(WritingStep, Double)] = [(.outline, 0.15), (.draft, 0.55), (.final, 0.3)]
    static let epsilonValue = 1e-9

    struct Input {
        var colleges: [College]
        var essays: EssaySet
        var drafts: [String: String]
        var status: [String: String]
        var hidden: [String: Bool]
        var commonAppPrompt: String
        var essaySchools: [String: Bool]
        var essayOption: [String: Int]

        init(workspace: Workspace, status: [String: String]) {
            colleges = workspace.colleges
            essays = workspace.essays
            drafts = workspace.essayDrafts
            self.status = status
            hidden = workspace.essayHidden
            commonAppPrompt = workspace.commonAppPrompt ?? ""
            essaySchools = workspace.essaySchools
            essayOption = workspace.essayOption
        }
    }

    // MARK: Essay groups (essayGroups and requiredItems in the web)

    struct SourceGroup {
        let key: String
        let kind: EssayGroup.Kind
        let title: String
        let items: [Essay]
        var colleges: [College]
    }

    /// Common App, one UC Application, one per other school, in list order.
    static func essayGroupsFor(_ input: Input) -> [SourceGroup] {
        let withOption = { (items: [Essay]) in items.map { EssayChoiceRules.withChosenOption($0, choice: input.essayOption[$0.id]) } }
        var groups = [SourceGroup(key: EssayCatalog.commonKey, kind: .common, title: "Common App personal statement",
                                  items: withOption(input.essays.commonApp), colleges: [])]
        var index: [String: Int] = [:]
        for college in input.colleges {
            guard let key = EssayCatalog.groupKey(for: college) else { continue }
            if index[key] == nil {
                let uc = key == EssayCatalog.ucKey
                let title = EssayLabels.schoolTitle(name: college.name, short: college.short).title
                index[key] = groups.count
                groups.append(SourceGroup(key: key, kind: uc ? .uc : .school, title: uc ? "UC Application" : (title.isEmpty ? key : title),
                                          items: withOption(input.essays.supplements[key] ?? []), colleges: []))
            }
            if let i = index[key] { groups[i].colleges.append(college) }
        }
        return groups
    }

    static func isOptional(_ essay: Essay) -> Bool {
        if essay.required == false { return true }
        if essay.label.range(of: #"\(optional\)|only if this applies"#, options: [.regularExpression, .caseInsensitive]) != nil { return true }
        return essay.prompt.range(of: #"^optional\b"#, options: [.regularExpression, .caseInsensitive]) != nil
    }

    static func isHidden(_ essay: Essay, _ input: Input) -> Bool {
        if input.hidden[essay.id] == true { return true }
        guard !input.commonAppPrompt.isEmpty, let choice = EssayChoiceRules.choice(of: essay) else { return false }
        return choice.group == "common" && essay.id != input.commonAppPrompt
    }

    static func countOf(_ essay: Essay, _ text: String?) -> Int {
        EssayMetrics.count(text ?? "", for: essay)
    }

    /// Required prompts, then the N picks of each choose-N set: final first, then the most written, then the longest.
    static func requiredItemsFor(_ group: SourceGroup, _ input: Input) -> [Essay] {
        var out: [Essay] = []
        var setOrder: [String] = []
        var sets: [String: (choose: Int, items: [Essay])] = [:]
        for essay in group.items where !isHidden(essay, input) {
            if let choice = EssayChoiceRules.choice(of: essay) {
                if sets[choice.group] == nil { setOrder.append(choice.group); sets[choice.group] = (choice.choose, []) }
                sets[choice.group]?.items.append(essay)
            } else if !isOptional(essay) {
                out.append(essay)
            }
        }
        for key in setOrder {
            guard let set = sets[key] else { continue }
            let isFinal = { (e: Essay) in input.status[e.id] == "final" ? 1 : 0 }
            let picks = TimelinePlan.stableSorted(set.items) { a, b in
                if isFinal(a) != isFinal(b) { return isFinal(a) > isFinal(b) }
                let ca = countOf(a, input.drafts[a.id]), cb = countOf(b, input.drafts[b.id])
                if ca != cb { return ca > cb }
                return a.limit > b.limit
            }
            out += picks.prefix(set.choose)
        }
        return out
    }

    // MARK: Work

    static func isCharacters(_ essay: Essay) -> Bool { essay.unit.range(of: "character", options: .caseInsensitive) != nil }

    static func words(_ essay: Essay) -> Double {
        max(1, (isCharacters(essay) ? Double(essay.limit) / 6 : Double(essay.limit)).rounded())
    }

    static func written(_ essay: Essay, _ text: String?) -> Double {
        let text = text ?? ""
        if isCharacters(essay) { return Double(text.unicodeScalars.count) / 6 }
        return Double(EssayMetrics.wordCount(text))
    }

    static func steps(_ essay: Essay, text: String?, status: String?) -> (state: WritingPlanEssay.State, steps: [(WritingStep, Double)]) {
        let total = words(essay)
        let done = min(total, written(essay, text))
        let started = status == "draft" || done > 0
        var out: [(WritingStep, Double)] = []
        if !started { out.append((.outline, total * shares[0].1)) }
        let draftLeft = total * shares[1].1 * (1 - done / total)
        if draftLeft > epsilonValue { out.append((.draft, draftLeft)) }
        out.append((.final, total * shares[2].1))
        return (started ? .draft : .notStarted, out)
    }

    struct Span: Equatable { let pace: Double; let start: Double; let end: Double }

    /// The pace for each task, earliest-due first: the lowest steady pace that gets the work up to the tightest
    /// finish-by date done in time, then the same again after it. Paces only fall. Days count from `start`.
    static func paceTasks(_ tasks: [(work: Double, finishBy: String?)], start: String) -> [Span] {
        var out: [Span] = []
        var time = 0.0
        var i = 0
        while i < tasks.count {
            var cum = 0.0
            var best = -1
            var bestRate = 0.0
            for k in i..<tasks.count {
                cum += tasks[k].work
                guard let finishBy = tasks[k].finishBy else { continue }
                let rate = cum / max(1, Double(TimelineDates.dayDiff(start, finishBy)) + 1 - time)
                if rate >= bestRate - epsilonValue { best = k; bestRate = rate }
            }
            // Only work without a deadline is left: the slowest pace.
            if best < 0 { best = tasks.count - 1 }
            let pace = min(maxDailyWords, max(minDailyWords, bestRate))
            for j in i...best {
                let end = time + tasks[j].work / pace
                out.append(Span(pace: pace, start: time, end: end))
                time = end
            }
            i = best + 1
        }
        return out
    }

    /// The day (0 = the start day) a task ending `end` days in is done.
    static func dayOfEnd(_ end: Double) -> Int { max(0, Int((end - epsilonValue).rounded(.up)) - 1) }

    static func weekIndexOf(_ day: Int, start: String) -> Int {
        let dow = TimelineDates.weekdayIndex(start)
        return day < 7 - dow ? 0 : (day - (7 - dow)) / 7 + 1
    }

    static func boundsOf(_ index: Int, start: String) -> (start: String, end: String, firstDay: Int, lastDay: Int) {
        let dow = TimelineDates.weekdayIndex(start)
        let monday = TimelineDates.addDays(start, -dow + 7 * index)
        let first = index == 0 ? 0 : 7 - dow + 7 * (index - 1)
        return (monday, TimelineDates.addDays(monday, 6), first, 6 - dow + 7 * index)
    }

    /// Aug 1 of the application season a deadline belongs to (a Jan 5 deadline's season began the August before).
    static func seasonStart(_ date: String) -> String {
        let year = Int(date.prefix(4)) ?? 0
        let month = Int(date.dropFirst(5).prefix(2)) ?? 0
        return String(format: "%04d-08-01", month >= 8 ? year : year - 1)
    }

    static func earliest(_ list: [TimelineSchoolDeadline?]) -> TimelineSchoolDeadline? {
        TimelinePlan.stableSorted(list.compactMap { $0 }) { $0.date < $1.date }.first
    }
}
