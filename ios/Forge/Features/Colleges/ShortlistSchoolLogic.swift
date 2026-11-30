import Foundation

// Pure rules for a shortlist school's page and card, ported from public/hub/school-detail.js and the aid
// parts of public/hub/deadline-plan.js so they can be tested.

/// The round the student picked ("EA · Nov 1", saved by lib/application-rounds.ts).
struct CollegesChosenRound: Hashable, Sendable {
    var plan: String
    var label: String
    var date: String?
}

/// What a year would likely cost this family.
struct CollegesCost: Hashable, Sendable {
    enum Basis: Sendable { case net, full }

    var text: String
    var fact: CollegesResearchFact?
    var basis: Basis
    /// "in-state" or "out-of-state", when the price depends on residency.
    var residency: String?
    var income: String?
    var budget: String?
    /// Nil when there's no number or no budget cap to compare.
    var fits: Bool?
}

/// One supplement prompt and how far its draft is.
struct CollegesSupplementItem: Identifiable, Hashable, Sendable {
    enum Status: String, Sendable { case final, draft, notStarted }

    var id: String
    var label: String
    var prompt: String
    var limit: Int
    var unit: String
    var count: Int
    var required: Bool
    var status: Status
}

struct CollegesResearchGroup: Identifiable, Hashable, Sendable {
    struct Row: Hashable, Sendable {
        var label: String
        var fact: CollegesResearchFact
    }

    var title: String
    var rows: [Row]
    var id: String { title }
}

/// An aid-form or scholarship deadline's form and a line on what it is.
struct CollegesAidForm: Hashable, Sendable {
    var id: String
    var form: String
    var note: String
}

enum CollegesSchoolPage {
    static let currentCycle = "2026-27"

    static let researchGroups: [(title: String, keys: [(key: String, label: String)])] = [
        ("Admissions", [("admit_rate", "Admit rate"), ("residency_admit_rate", "In-state / out-of-state"), ("ed_admit_rate", "Early admit rate"), ("sat_mid50", "SAT middle 50%"), ("act_mid50", "ACT middle 50%"), ("gpa_note", "GPA"), ("test_policy", "Testing")]),
        ("Cost and aid", [("sticker_cost", "Cost of attendance"), ("meets_full_need", "Need-based aid"), ("css_profile", "CSS Profile"), ("merit_aid", "Merit aid"), ("net_price_lt30k", "Net price, under $30k income"), ("net_price_30_48k", "Net price, $30–48k"), ("net_price_48_75k", "Net price, $48–75k"), ("net_price_75_110k", "Net price, $75–110k"), ("net_price_gt110k", "Net price, over $110k")]),
        ("Applying", [("ed_ea_options", "Early rounds"), ("interview", "Interview"), ("demonstrated_interest", "Demonstrated interest"), ("major_notes", "Your major"), ("notes", "Notes")]),
    ]

    static let netPriceKey = ["lt30": "net_price_lt30k", "30-48": "net_price_30_48k", "48-75": "net_price_48_75k", "75-110": "net_price_75_110k", "gt110": "net_price_gt110k"]
    static let incomeLabel = ["lt30": "under $30k", "30-48": "$30–48k", "48-75": "$48–75k", "75-110": "$75–110k", "gt110": "over $110k"]
    /// The top of each yearly budget bucket. "50plus" and "unsure" set no cap.
    static let budgetCap: [String: Int] = ["lt15": 15000, "15-30": 30000, "30-50": 50000]
    static let budgetLabel = ["lt15": "under $15k a year", "15-30": "$15–30k a year", "30-50": "$30–50k a year", "50plus": "$50k+ a year"]
    /// Facts the page shows under "For you" or "Application", so Research facts doesn't repeat them.
    static let shownAbove: Set<String> = ["admit_rate", "test_policy", "ed_ea_options", "interview", "demonstrated_interest"]

    // MARK: Round

    static func chosenRound(_ college: College) -> CollegesChosenRound? {
        let label = (college.deadline ?? "").trimmingCharacters(in: .whitespaces)
        guard let cut = label.firstIndex(of: "·"), cut > label.startIndex else { return nil }
        let plan = label[..<cut].trimmingCharacters(in: .whitespaces)
        let match = (college.deadlines ?? []).first { $0.plan.trimmingCharacters(in: .whitespaces).lowercased() == plan.lowercased() }
        return CollegesChosenRound(plan: plan, label: label, date: match?.date)
    }

    /// The card's round text: "EA · Nov 1", or that none is chosen yet.
    static func roundText(_ college: College) -> String {
        chosenRound(college)?.label ?? "Round not chosen"
    }

    // MARK: Badges and facts

    /// A verdict that only names a tier was copied from the tier when the school was added and goes stale when the
    /// student changes the Tier menu; only other labels are worth showing.
    static func showsVerdict(_ verdict: Verdict?) -> Bool {
        guard let label = verdict?.label.trimmingCharacters(in: .whitespaces), !label.isEmpty else { return false }
        return !["reach", "target", "safety", "likely"].contains(label.lowercased())
    }

    /// "last cycle" for the cycle before the current one, "<cycle> cycle" for older ones, nil when current or unknown.
    static func cycleTag(_ cycle: String, current: String = currentCycle) -> String? {
        guard !cycle.isEmpty, cycle != current, let year = Int(current.prefix(4)) else { return nil }
        let previous = "\(year - 1)-\(String(year).suffix(2))"
        return cycle == previous ? "last cycle" : "\(cycle) cycle"
    }

    static func fact(_ facts: [CollegesResearchFact], _ key: String) -> CollegesResearchFact? {
        facts.first { $0.key == key && !$0.value.isEmpty }
    }

    /// Whether Research facts lists a fact: not one shown above, and of the net prices by income only the family's
    /// own band (all five when the band is unknown, none when they aren't applying for aid).
    static func keepsResearchFact(_ key: String, prefs: CollegesMoneyPrefs) -> Bool {
        if shownAbove.contains(key) { return false }
        guard Set(netPriceKey.values).contains(key) else { return true }
        if prefs.needAid == false { return false }
        guard let own = prefs.incomeBracket.flatMap({ netPriceKey[$0] }) else { return true }
        return own == key
    }

    /// Every kept fact, grouped: known keys under their group, anything else under "Other". Empty groups are left out.
    static func researchGroups(_ facts: [CollegesResearchFact], prefs: CollegesMoneyPrefs) -> [CollegesResearchGroup] {
        let list = facts.filter { !$0.value.isEmpty && keepsResearchFact($0.key, prefs: prefs) }
        var known = Set<String>()
        var groups = researchGroups.map { group in
            CollegesResearchGroup(title: group.title, rows: group.keys.flatMap { pair in
                known.insert(pair.key)
                return list.filter { $0.key == pair.key }.map { CollegesResearchGroup.Row(label: pair.label, fact: $0) }
            })
        }
        let other = list.filter { !known.contains($0.key) }
            .map { CollegesResearchGroup.Row(label: $0.key.replacingOccurrences(of: "_", with: " "), fact: $0) }
        if !other.isEmpty { groups.append(CollegesResearchGroup(title: "Other", rows: other)) }
        return groups.filter { !$0.rows.isEmpty }
    }

    // MARK: Cost

    /// The highest dollar amount in a text, so a range is judged by its top: "$12,000–$19,500" → 19500,
    /// "about $18k" → 18000. Nil when there is none.
    static func dollars(_ text: String) -> Int? {
        amounts(text).max()
    }

    private static func amounts(_ text: String) -> [Int] {
        let regex = /\$\s?(\d[\d,]*(?:\.\d+)?)\s*(k\b)?/.ignoresCase()
        return text.matches(of: regex).compactMap { match in
            guard let n = Double(match.output.1.replacingOccurrences(of: ",", with: "")) else { return nil }
            return Int((match.output.2 != nil ? n * 1000 : n).rounded())
        }
    }

    /// The two-letter state at the end of "Ann Arbor, MI".
    static func schoolState(_ location: String?) -> String? {
        guard let match = (location ?? "").firstMatch(of: /,\s*([A-Z]{2})\s*$/) else { return nil }
        return String(match.output.1)
    }

    /// The researched net price for the family's income band, else the list's own estimate; or, when they aren't
    /// applying for need-based aid, the full cost. `state` is the school's state, `residency` the student's.
    static func costForYou(_ college: College, facts: [CollegesResearchFact], netPriceForYou: String?, prefs: CollegesMoneyPrefs, residency: String, state: String?) -> CollegesCost? {
        let cap = prefs.budget.flatMap { budgetCap[$0] }
        let budget = prefs.budget.flatMap { budgetLabel[$0] }
        if prefs.needAid == false {
            return fullCost(college, facts: facts, residency: residency, state: state, cap: cap, budget: budget)
        }
        let fact = prefs.incomeBracket.flatMap { netPriceKey[$0] }.flatMap { fact(facts, $0) }
        let text = fact?.value ?? netPriceForYou ?? ""
        guard !text.isEmpty else { return nil }
        let price = dollars(text)
        return CollegesCost(
            text: text, fact: fact, basis: .net,
            income: prefs.incomeBracket.flatMap { incomeLabel[$0] }, budget: budget,
            fits: price.flatMap { p in cap.map { p <= $0 } }
        )
    }

    /// The full cost of attendance. When the school prices residents apart, the student's residency picks the
    /// price (first amount for residents, the highest for everyone else); unknown residency gives no verdict.
    private static func fullCost(_ college: College, facts: [CollegesResearchFact], residency: String, state: String?, cap: Int?, budget: String?) -> CollegesCost? {
        let fact = fact(facts, "sticker_cost")
        let text = fact?.value ?? college.coa ?? ""
        guard !text.isEmpty else { return nil }
        var price = dollars(text)
        var place: String?
        let split = text.contains(/non-?resident|out-of-state|non-[A-Z][a-z]+ns?\b/)
        if split {
            let home = residency.trimmingCharacters(in: .whitespaces).uppercased()
            if let state = state ?? schoolState(college.location), home.wholeMatch(of: /[A-Z]{2}/) != nil {
                place = state == home ? "in-state" : "out-of-state"
                price = place == "in-state" ? amounts(text).first : dollars(text)
            } else {
                price = nil
            }
        }
        let shown = price.map { "$" + $0.formatted(.number.grouping(.automatic).locale(Locale(identifier: "en_US"))) }
        return CollegesCost(
            text: shown ?? (split ? "Depends on your residency" : text), fact: fact, basis: .full, residency: place,
            income: nil, budget: budget, fits: price.flatMap { p in cap.map { p <= $0 } }
        )
    }

    /// " a year for family incomes $48–75k" and the like, after the cost's number.
    static func costLabel(_ cost: CollegesCost) -> String {
        if cost.basis == .full {
            let place = cost.residency.map { "\($0) " } ?? ""
            return cost.text.hasPrefix("$")
                ? " a year, the full \(place)cost: you aren't applying for need-based aid"
                : ": you aren't applying for need-based aid, so you'd pay the full cost"
        }
        let perYear = cost.text.localizedCaseInsensitiveContains("a year") ? "" : " a year"
        if cost.fact != nil, let income = cost.income { return "\(perYear) for family incomes \(income)" }
        return "\(perYear), estimated"
    }

    // MARK: Supplements

    /// The school's supplement prompts with how far each one is. UC campuses share the UC Application's prompts.
    /// `skipped` when the student isn't writing supplements for the school.
    static func supplements(_ workspace: Workspace, college: College, essayStatus: [String: String]) -> (skipped: Bool, items: [CollegesSupplementItem]) {
        let keys = [college.slug] + (CollegesShortlist.isUCCampus(college) ? ["uc-application"] : [])
        let skipped = keys.contains { workspace.essaySchools[$0] == false }
        let items = keys.flatMap { workspace.essays.supplements[$0] ?? [] }
            .filter { !$0.id.isEmpty && workspace.essayHidden[$0.id] != true }
            .map { essay in
                let count = essay.length(of: workspace.essayDrafts[essay.id] ?? "")
                let status: CollegesSupplementItem.Status = essayStatus[essay.id] == "final" ? .final : count > 0 ? .draft : .notStarted
                return CollegesSupplementItem(
                    id: essay.id, label: essay.label, prompt: essay.prompt, limit: essay.limit, unit: essay.unit.isEmpty ? "words" : essay.unit,
                    count: count, required: essay.required != false && !essay.label.localizedCaseInsensitiveContains("optional"), status: status
                )
            }
        return (skipped, items)
    }

    // MARK: Aid deadlines

    /// "aid" (FAFSA, CSS Profile, a school's aid form), "scholarship" (merit, fellows) or nil for anything else.
    static func aidKind(_ plan: String) -> String? {
        if plan.contains(/(?i)financial aid|fafsa|css profile|\bcss\b|\baid\b/) { return "aid" }
        if plan.contains(/(?i)scholarship|merit|fellow/) { return "scholarship" }
        return nil
    }

    /// Need-based aid dates go when the student isn't applying for aid, scholarship dates when they said no to merit money.
    static func showsDeadline(_ plan: String, prefs: CollegesMoneyPrefs) -> Bool {
        switch aidKind(plan) {
        case "aid": prefs.needAid != false
        case "scholarship": prefs.meritInterest != "no"
        default: true
        }
    }

    static func aidForm(_ plan: String) -> CollegesAidForm? {
        switch aidKind(plan) {
        case "scholarship":
            CollegesAidForm(id: "scholarship", form: "Scholarship", note: "Merit money. Some schools need a separate application, or an early round, to be considered.")
        case "aid" where plan.localizedCaseInsensitiveContains("fafsa"):
            CollegesAidForm(id: "fafsa", form: "FAFSA", note: "The federal form for grants, loans and work-study. Free at studentaid.gov.")
        case "aid" where plan.localizedCaseInsensitiveContains("css"):
            CollegesAidForm(id: "css", form: "CSS Profile", note: "The College Board form many private colleges use for their own grants. Fee waivers for many families.")
        case "aid":
            CollegesAidForm(id: "school", form: "School aid form", note: "The school's own date for need-based aid. Filing by it keeps you in line for its grant money.")
        default:
            nil
        }
    }

    /// The school's aid and scholarship dates the student still needs, by date, grouped.
    static func aidDeadlineGroups(_ deadlines: [CollegesSchoolDeadline], prefs: CollegesMoneyPrefs) -> [(title: String, rows: [CollegesSchoolDeadline])] {
        let rows = deadlines.filter { !$0.plan.isEmpty && aidKind($0.plan) != nil && showsDeadline($0.plan, prefs: prefs) }
            .sorted { $0.date < $1.date }
        return [("aid", "Financial aid"), ("scholarship", "Scholarships")]
            .map { kind, title in (title, rows.filter { aidKind($0.plan) == kind }) }
            .filter { !$0.rows.isEmpty }
    }

    /// Admission rounds and their materials; aid and scholarship dates have their own row.
    static func roundDeadlines(_ deadlines: [CollegesSchoolDeadline]) -> [CollegesSchoolDeadline] {
        deadlines.filter { !$0.plan.isEmpty && aidKind($0.plan) == nil }
    }

    /// The deadlines from the full workspace record, else Core's copy (which has no projected dates).
    static func deadlines(_ college: College, extras: CollegesSchoolExtras?) -> [CollegesSchoolDeadline] {
        if let extras, !extras.deadlines.isEmpty { return extras.deadlines }
        return (college.deadlines ?? []).map { CollegesSchoolDeadline(plan: $0.plan, date: $0.date) }
    }

    /// "below", "inside" or "above", for "Your SAT 1500 is inside the 1450–1560 middle 50%".
    static func positionWord(_ position: String) -> String {
        switch position {
        case "below": "below"
        case "above": "above"
        default: "inside"
        }
    }
}
