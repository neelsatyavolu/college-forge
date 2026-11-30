import Foundation
import Testing
@testable import Forge

// Synthetic schools and numbers only. Mirrors tests/school-detail.test.cjs for public/hub/school-detail.js.

private func school(_ slug: String = "alder-college", deadline: String? = nil, deadlines: [PlanDeadline] = []) -> College {
    var college = College(slug: slug, name: "Alder College")
    college.deadline = deadline
    college.deadlines = deadlines
    return college
}

private func fact(_ key: String, _ value: String, cycle: String = "2026-27") -> CollegesResearchFact {
    CollegesResearchFact(key: key, value: value, sourceUrl: "https://alder.example.edu/facts", cycle: cycle)
}

@Suite("Shortlist school page")
struct ShortlistSchoolTests {
    @Test func chosenRoundComesFromTheSavedLabel() {
        let college = school(deadline: "EA · Nov 1", deadlines: [PlanDeadline(plan: "ED", date: "2026-11-01"), PlanDeadline(plan: "ea", date: "2026-11-02")])
        #expect(CollegesSchoolPage.chosenRound(college) == CollegesChosenRound(plan: "EA", label: "EA · Nov 1", date: "2026-11-02"))
        #expect(CollegesSchoolPage.roundText(college) == "EA · Nov 1")
        #expect(CollegesSchoolPage.chosenRound(school(deadline: "Nov 1")) == nil)
        #expect(CollegesSchoolPage.chosenRound(school(deadline: "· Nov 1")) == nil)
        #expect(CollegesSchoolPage.roundText(school()) == "Round not chosen")
    }

    @Test func tierOnlyVerdictsAreHidden() {
        #expect(!CollegesSchoolPage.showsVerdict(Verdict(tone: "caution", label: "Reach")))
        #expect(!CollegesSchoolPage.showsVerdict(Verdict(tone: "good", label: " likely ")))
        #expect(!CollegesSchoolPage.showsVerdict(Verdict(tone: "good", label: "Safety")))
        #expect(!CollegesSchoolPage.showsVerdict(nil))
        #expect(CollegesSchoolPage.showsVerdict(Verdict(tone: "good", label: "Strong fit")))
    }

    @Test func cycleTags() {
        #expect(CollegesSchoolPage.cycleTag("2026-27") == nil)
        #expect(CollegesSchoolPage.cycleTag("") == nil)
        #expect(CollegesSchoolPage.cycleTag("2025-26") == "last cycle")
        #expect(CollegesSchoolPage.cycleTag("2023-24") == "2023-24 cycle")
    }

    @Test func dollarsTakeTheTopOfARange() {
        #expect(CollegesSchoolPage.dollars("$23,450 a year") == 23450)
        #expect(CollegesSchoolPage.dollars("about $18k") == 18000)
        #expect(CollegesSchoolPage.dollars("$12,000–$19,500") == 19500)
        #expect(CollegesSchoolPage.dollars("varies") == nil)
    }

    @Test func netPriceForTheFamilyBandAgainstTheBudget() throws {
        let facts = [fact("net_price_48_75k", "$14,200 a year"), fact("net_price_gt110k", "$61,000")]
        let prefs = CollegesMoneyPrefs(needAid: true, incomeBracket: "48-75", budget: "lt15")
        let cost = try #require(CollegesSchoolPage.costForYou(school(), facts: facts, netPriceForYou: "$30,000", prefs: prefs, residency: "", state: nil))
        #expect(cost.text == "$14,200 a year")
        #expect(cost.fits == true)
        #expect(cost.basis == .net)
        #expect(CollegesSchoolPage.costLabel(cost) == " for family incomes $48–75k")

        // No researched band: the list's estimate, and over a $30k budget.
        let estimate = try #require(CollegesSchoolPage.costForYou(school(), facts: [], netPriceForYou: "$31,000", prefs: CollegesMoneyPrefs(budget: "15-30"), residency: "", state: nil))
        #expect(estimate.text == "$31,000")
        #expect(estimate.fits == false)
        #expect(CollegesSchoolPage.costLabel(estimate) == " a year, estimated")
        #expect(CollegesSchoolPage.costForYou(school(), facts: [], netPriceForYou: nil, prefs: CollegesMoneyPrefs(), residency: "", state: nil) == nil)
    }

    @Test func notApplyingForAidPaysTheFullCostByResidency() throws {
        var college = school()
        college.location = "Springfield, OR"
        let facts = [fact("sticker_cost", "$31,000 residents, $68,000 nonresidents")]
        let noAid = CollegesMoneyPrefs(needAid: false, budget: "30-50")
        let home = try #require(CollegesSchoolPage.costForYou(college, facts: facts, netPriceForYou: nil, prefs: noAid, residency: "or", state: nil))
        #expect(home.text == "$31,000")
        #expect(home.residency == "in-state")
        #expect(home.fits == true)
        let away = try #require(CollegesSchoolPage.costForYou(college, facts: facts, netPriceForYou: nil, prefs: noAid, residency: "WA", state: "OR"))
        #expect(away.text == "$68,000")
        #expect(away.fits == false)
        #expect(CollegesSchoolPage.costLabel(away) == " a year, the full out-of-state cost: you aren't applying for need-based aid")
        let unknown = try #require(CollegesSchoolPage.costForYou(college, facts: facts, netPriceForYou: nil, prefs: noAid, residency: "", state: nil))
        #expect(unknown.text == "Depends on your residency")
        #expect(unknown.fits == nil)
    }

    @Test func researchGroupsKeepOnlyTheFamilysBandAndSkipFactsShownAbove() {
        let facts = [
            fact("admit_rate", "9%"), fact("sat_mid50", "1400–1540"), fact("net_price_lt30k", "$3,000"),
            fact("net_price_48_75k", "$9,000"), fact("meets_full_need", "Meets full need"), fact("campus_safety", "Escort service"),
        ]
        let groups = CollegesSchoolPage.researchGroups(facts, prefs: CollegesMoneyPrefs(needAid: true, incomeBracket: "48-75"))
        #expect(groups.map(\.title) == ["Admissions", "Cost and aid", "Other"])
        #expect(groups[0].rows.map(\.label) == ["SAT middle 50%"])
        #expect(groups[1].rows.map(\.label) == ["Need-based aid", "Net price, $48–75k"])
        #expect(groups[2].rows.map(\.label) == ["campus safety"])
        let noAid = CollegesSchoolPage.researchGroups(facts, prefs: CollegesMoneyPrefs(needAid: false))
        #expect(noAid[1].rows.map(\.label) == ["Need-based aid"])
        let unknownBand = CollegesSchoolPage.researchGroups(facts, prefs: CollegesMoneyPrefs())
        #expect(unknownBand[1].rows.count == 3)
    }

    @Test func supplementsCountDraftsAndShareUCPrompts() {
        var ws = Workspace.empty
        ws.essays.supplements = [
            "alder-college": [Essay(id: "a1", label: "Why Alder", prompt: "Why us?", limit: 250), Essay(id: "a2", label: "Optional: anything else", prompt: "", limit: 100), Essay(id: "a3", label: "Hidden", prompt: "", limit: 100)],
            "uc-application": [Essay(id: "uc1", label: "PIQ 1", prompt: "Leadership", limit: 350)],
        ]
        ws.essayDrafts = ["a1": "Three short words", "uc1": "done"]
        ws.essayHidden = ["a3": true]
        let (skipped, items) = CollegesSchoolPage.supplements(ws, college: school(), essayStatus: ["a2": "draft"])
        #expect(!skipped)
        #expect(items.map(\.id) == ["a1", "a2"])
        #expect(items[0].count == 3)
        #expect(items[0].status == .draft)
        #expect(items[1].status == .notStarted)
        #expect(items[1].required == false)

        let uc = College(slug: "university-of-california-alder", name: "University of California-Alder")
        let ucItems = CollegesSchoolPage.supplements(ws, college: uc, essayStatus: ["uc1": "final"]).items
        #expect(ucItems.map(\.id) == ["uc1"])
        #expect(ucItems[0].status == .final)

        ws.essaySchools = ["alder-college": false]
        #expect(CollegesSchoolPage.supplements(ws, college: school(), essayStatus: [:]).skipped)
    }

    @Test func aidDatesFollowTheStudentsChoices() {
        let deadlines = [
            CollegesSchoolDeadline(plan: "EA", date: "2026-11-01"),
            CollegesSchoolDeadline(plan: "CSS Profile (EA)", date: "2026-11-15"),
            CollegesSchoolDeadline(plan: "FAFSA priority", date: "2027-02-01"),
            CollegesSchoolDeadline(plan: "Merit scholarship", date: "2026-12-01"),
            CollegesSchoolDeadline(plan: "Institutional aid form", date: "2027-01-15"),
        ]
        #expect(CollegesSchoolPage.roundDeadlines(deadlines).map(\.plan) == ["EA"])
        let all = CollegesSchoolPage.aidDeadlineGroups(deadlines, prefs: CollegesMoneyPrefs())
        #expect(all.map(\.title) == ["Financial aid", "Scholarships"])
        #expect(all[0].rows.map(\.plan) == ["CSS Profile (EA)", "Institutional aid form", "FAFSA priority"])
        #expect(CollegesSchoolPage.aidForm("FAFSA priority")?.form == "FAFSA")
        #expect(CollegesSchoolPage.aidForm("CSS Profile (EA)")?.form == "CSS Profile")
        #expect(CollegesSchoolPage.aidForm("Institutional aid form")?.form == "School aid form")
        #expect(CollegesSchoolPage.aidForm("Merit scholarship")?.id == "scholarship")
        #expect(CollegesSchoolPage.aidForm("ED II") == nil)

        let noAid = CollegesSchoolPage.aidDeadlineGroups(deadlines, prefs: CollegesMoneyPrefs(needAid: false))
        #expect(noAid.map(\.title) == ["Scholarships"])
        let noMerit = CollegesSchoolPage.aidDeadlineGroups(deadlines, prefs: CollegesMoneyPrefs(meritInterest: "no"))
        #expect(noMerit.map(\.title) == ["Financial aid"])
    }

    @Test func snapshotDecodesOnlyWhatThePageNeeds() throws {
        let json = #"""
        {"revision": 4, "essayStatus": {"a1": "final"},
         "onboarding": {"listPrefs": {"ambition": "balanced", "needAid": false, "incomeBracket": "30-48", "budget": "15-30"},
                        "interview": {"phase": "done", "meritInterest": "no"}},
         "colleges": [
           {"slug": "alder-college", "name": "Alder College", "netPriceForYou": "$12,000", "supplementsNeeded": "no",
            "deadlines": [{"plan": "RD", "date": "2027-01-05", "projectedFrom": "2026-01-05"}],
            "research": {"checkedAt": "2026-08-01", "needsReview": true,
                         "facts": [{"key": "admit_rate", "value": "12%", "sourceUrl": "https://alder.example.edu", "cycle": "2025-26", "thirdParty": true}, 7]}},
           {"slug": "birch-university", "name": "Birch University"}
         ]}
        """#
        let snapshot = try JSONDecoder().decode(CollegesSchoolSnapshot.self, from: Data(json.utf8))
        #expect(snapshot.prefs == CollegesMoneyPrefs(needAid: false, incomeBracket: "30-48", budget: "15-30", meritInterest: "no"))
        #expect(snapshot.essayStatus == ["a1": "final"])
        let alder = try #require(snapshot.colleges["alder-college"])
        #expect(alder.netPriceForYou == "$12,000")
        #expect(alder.supplementsNeeded == "no")
        #expect(alder.deadlines == [CollegesSchoolDeadline(plan: "RD", date: "2027-01-05", projectedFrom: "2026-01-05")])
        #expect(alder.research?.needsReview == true)
        #expect(alder.research?.facts.map(\.key) == ["admit_rate"])
        #expect(alder.research?.facts.first?.thirdParty == true)
        #expect(snapshot.colleges["birch-university"]?.research == nil)
    }

    @Test func insightsDecodeLeniently() throws {
        let json = #"""
        {"success": true, "data": {"slug": "alder-college", "logo": "/logos/alder.png", "setting": "Suburban, 200-acre campus",
          "fit": {"tier": "target", "label": "Target", "reasons": ["Your SAT is inside the middle 50%"], "cautions": []},
          "comparisons": [{"label": "SAT", "yours": 1480, "theirs": "1400–1540 middle 50%", "position": "within", "fromAct": true}],
          "major": {"intended": "Biology", "offered": null, "switching": [{"major": "Nursing", "label": "Hard", "level": 3}], "checked": true},
          "explore": {"slug": "alder-college", "state": "OR"}}}
        """#
        let insights = try JSONDecoder().decode(DataEnvelope<CollegesSchoolInsights>.self, from: Data(json.utf8)).data
        #expect(insights.logo == "/logos/alder.png")
        #expect(insights.fit?.tier == .target)
        #expect(insights.comparisons.first?.fromAct == true)
        #expect(insights.comparisons.first?.yours == 1480)
        #expect(CollegesSchoolPage.positionWord(insights.comparisons[0].position) == "inside")
        #expect(insights.major?.offered == nil)
        #expect(insights.major?.switching.first?.level == 3)
        #expect(insights.explore?.state == "OR")
    }
}

@Suite("List balance preview")
struct CollegesBalancePreviewTests {
    @Test func stepsFromThePreviewAndClosesOnTheSavedBalance() {
        #expect(CollegesAmbition.previewStep(saved: .balanced, previewing: nil, up: true) == .ambitious)
        #expect(CollegesAmbition.previewStep(saved: .balanced, previewing: nil, up: false) == .conservative)
        #expect(CollegesAmbition.previewStep(saved: .balanced, previewing: .ambitious, up: false) == nil)
        #expect(CollegesAmbition.previewStep(saved: .conservative, previewing: .balanced, up: true) == .ambitious)
        #expect(CollegesAmbition.previewStep(saved: .ambitious, previewing: nil, up: true) == nil)
    }

    @Test func previewSummaryNamesTheChanges() throws {
        var preview = try JSONDecoder().decode(CollegesRebalancePreview.self, from: Data(#"{"success":true,"added":["Alder College"],"removed":["Birch University","Cedar Institute"],"gaps":[]}"#.utf8))
        preview.ambition = .ambitious
        #expect(preview.summary == "More reaches: Adds Alder College. Removes Birch University, Cedar Institute. Press Rebalance list to save it.")
        let unchanged = CollegesRebalancePreview(ambition: .conservative, added: [], removed: [])
        #expect(unchanged.summary == "More likely options: Your list wouldn’t change: every school on it is one you or the copilot added, or it already fits. Press Rebalance list to save it.")
    }

    @Test func previewRequestSavesNothing() throws {
        let request = try APIRequest.json("POST", "/api/workspace", ["action": "rebalance-preview", "ambition": CollegesAmbition.ambitious.rawValue])
        let body = try JSONDecoder().decode([String: String].self, from: try #require(request.body))
        #expect(body == ["action": "rebalance-preview", "ambition": "ambitious"])
    }
}

@Suite("Official rankings links")
struct OfficialRankingMatchTests {
    private func row(_ name: String, state: String?) throws -> OfficialRankingRow {
        let stateField = state.map { #", "state": "\#($0)""# } ?? ""
        return try JSONDecoder().decode(OfficialRankingRow.self, from: Data(#"{"rank": 1, "name": "\#(name)"\#(stateField)}"#.utf8))
    }

    private func item(_ slug: String, _ name: String, state: String) -> ExploreItem {
        var facets = ExploreFacets()
        facets.state = state
        return ExploreItem(college: College(slug: slug, name: name), extras: ExploreRowExtras(slug: slug, facets: facets))
    }

    @Test func namesMatchLoosely() {
        #expect(OfficialRankingMatch.nameKey("University of Alder--North Bend") == "university of alder north bend")
        #expect(OfficialRankingMatch.nameKey("The College of Arts & Sciences") == "college of arts and sciences")
    }

    @Test func prefersTheSameStateThenAnyState() throws {
        let index = OfficialRankingMatch.index([
            item("alder-or", "Alder College", state: "OR"),
            item("alder-me", "Alder College", state: "ME"),
            item("birch", "University of Birch-North Bend", state: "WA"),
        ])
        #expect(OfficialRankingMatch.item(for: try row("Alder College", state: "ME"), in: index)?.id == "alder-me")
        #expect(OfficialRankingMatch.item(for: try row("Alder College", state: nil), in: index)?.id == "alder-or")
        #expect(OfficialRankingMatch.item(for: try row("University of Birch--North Bend", state: "WA"), in: index)?.id == "birch")
        #expect(OfficialRankingMatch.item(for: try row("Cedar Institute", state: "CA"), in: index) == nil)
    }

    @Test func searchMatchesNameOrPlace() throws {
        let rows = [try row("Alder College", state: "OR"), try row("Birch University", state: "WA")]
        #expect(OfficialRankingMatch.filter(rows, query: "birch").map(\.name) == ["Birch University"])
        #expect(OfficialRankingMatch.filter(rows, query: " or ").map(\.name) == ["Alder College"])
        #expect(OfficialRankingMatch.filter(rows, query: "").count == 2)
    }
}
