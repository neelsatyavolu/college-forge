import Foundation
import Testing
@testable import Forge

/// The parent dashboard's tabs (public/hub/ParentTabs.jsx) over a synthetic /api/parent/:id reply.
@Suite("Parent dashboard tabs")
struct ParentTabsTests {
    private func dashboard(level: String = "basic", extra: String = "") throws -> ParentDashboardData {
        let json = """
        {"level":"\(level)","levelLabel":"Basic","levelSummary":"apps","student":{"name":"Sam Student","cycle":"Fall 2027"},
         "progress":{"flags":[],"apps":[
           {"id":"a1","name":"Alpha U","status":"in_progress","stage":"working","round":"EA","deadline":"2026-12-15","submittedAt":"",
            "decision":{"state":"none","portalText":""},"missing":[],"followUps":[],"portalLinked":false,
            "odds":{"percent":40,"low":30,"high":50,"baselineSource":"CDS"}},
           {"id":"a2","name":"Beta College","status":"complete","stage":"waiting","round":"RD","deadline":"2026-11-01","submittedAt":"2026-10-30",
            "decision":{"state":"none","portalText":""},"decisionDate":{"date":"2027-03-20","kind":"Decision","estimated":true},
            "missing":["Mid-year report","Teacher letter"],"followUps":[],"portalLinked":true,
            "portal":{"checkedAt":1,"statusText":"Under review","update":"","checklist":[{"item":"Transcript","status":"Received","done":true},{"item":"Teacher letter","status":"Awaiting","done":false}]}},
           {"id":"a3","name":"Gamma Institute","status":"complete","stage":"waiting","round":"ED","deadline":"2026-11-01","submittedAt":"2026-10-20",
            "decision":{"state":"hidden","portalText":""},"missing":[],"followUps":[],"portalLinked":true,
            "portal":{"checkedAt":1,"statusText":"","update":"","checklist":[]}},
           {"id":"a4","name":"Delta State","status":"complete","stage":"waiting","round":"EA","deadline":"2026-11-01","submittedAt":"2026-10-25",
            "decision":{"state":"revealed","portalText":"Congratulations!","result":"admitted"},"decisionNote":"So happy","missing":[],"followUps":[],"portalLinked":true},
           {"id":"a5","name":"Epsilon U","status":"denied","stage":"denied","round":"RD","deadline":"2026-11-01","submittedAt":"2026-10-25",
            "decision":{"state":"recorded","portalText":""},"missing":["Old item"],"followUps":[]}
         ]},
         "criticalDates":[{"date":"2026-12-01","label":"FAFSA check","detail":""},{"date":"2026-01-01","label":"Past date","detail":""}]
         \(extra)}
        """
        return try JSONDecoder().decode(ParentDashboardData.self, from: Data(json.utf8))
    }

    @Test func extrasCarryOddsAndPortalLinks() throws {
        let d = try dashboard()
        #expect(d.extras["a1"]?.odds?.percent == 40)
        #expect(d.extras["a1"]?.odds?.summary == "", "no reasons below Full")
        #expect(d.extras["a1"]?.portalLinked == false)
        #expect(d.extras["a2"]?.portalLinked == true)
        #expect(d.extras["a5"]?.odds == nil)
    }

    @Test func outcomeNeverShowsAHiddenDecision() throws {
        let apps = try dashboard().progress.apps
        #expect(ParentTabsLogic.outcome(apps[0]) == nil)
        #expect(ParentTabsLogic.outcome(apps[2]) == nil, "posted but not opened")
        #expect(ParentTabsLogic.outcome(apps[3]) == ParentOutcome(label: AppStatus.admitted.label, status: .admitted))
        #expect(ParentTabsLogic.outcome(apps[4])?.status == .denied)
    }

    @Test func planCountsLikeTheWeb() throws {
        let plan = ParentPlan(try dashboard(), today: "2026-11-30")
        #expect(plan.submitted == 4, "sent or decided, not still being written")
        #expect(plan.posted.map(\.id) == ["a3"])
        #expect(plan.opened.map(\.id) == ["a4", "a5"])
    }

    @Test func tabsFollowTheLevel() throws {
        let d = try dashboard()
        let basic = ParentTabsLogic.tabs(for: d, plan: ParentPlan(d))
        #expect(basic.map(\.tab) == [.overview, .progress, .portals, .decisions, .dates])
        #expect(basic.map(\.count) == [nil, 5, nil, 3, nil], "decisions counts opened and posted")
        let fullData = try dashboard(level: "full", extra: #","colleges":[],"profile":{},"essays":{"commonApp":[],"supplements":{}}"#)
        let full = ParentTabsLogic.tabs(for: fullData, plan: ParentPlan(fullData))
        #expect(full.map(\.tab) == [.overview, .progress, .portals, .decisions, .dates, .more, .profile])
        let counselorData = try dashboard(extra: #","role":"counselor","notes":[{"id":"n1","body":"Hi","author":"Ms. Lee","createdAt":1,"mine":true}]"#)
        let counselor = ParentTabsLogic.tabs(for: counselorData, plan: ParentPlan(counselorData))
        #expect(counselor.map(\.tab).contains(.notes) && counselor.first { $0.tab == .notes }?.count == 1)
    }

    @Test func portalsPutMissingFirstAndListUnlinked() throws {
        let d = try dashboard()
        let groups = ParentTabsLogic.portals(d.progress.apps, extras: d.extras)
        #expect(groups.linked.map(\.id) == ["a2", "a3", "a4"])
        #expect(groups.unlinked.map(\.id) == ["a1", "a5"])
    }

    @Test func decisionsSplitOpenedPostedAndWaiting() throws {
        let d = try dashboard()
        let plan = ParentPlan(d, today: "2026-11-30")
        #expect(plan.opened.map(\.id) == ["a4", "a5"])
        #expect(plan.posted.map(\.id) == ["a3"])
        #expect(plan.waiting.map(\.id) == ["a2"], "only sent applications wait for a decision")
        #expect(ParentTabsLogic.decisionWhen(plan.waiting[0], extra: d.extras["a2"]).hasSuffix("(est.)"))
    }

    @Test func datesMergeDeadlinesAndDecisionsAndDropPastOnes() throws {
        let rows = ParentPlan(try dashboard(), today: "2026-11-30").dates
        #expect(rows.map(\.title) == ["FAFSA check", "EA · Application deadline", "Decision release · estimated"])
        #expect(rows.map(\.detail) == ["", "Alpha U", "Beta College"])
    }
}
