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

    @Test func summaryCountsLikeTheWeb() throws {
        let s = ParentTabsLogic.summary(try dashboard().progress.apps, today: "2026-11-30")
        #expect(s.submitted == 4 && s.total == 5)
        #expect(s.missing == 2, "only active applications count; a denied one's old item doesn't")
        #expect(s.decided == 2)
        #expect(s.nextDeadline == "2026-12-15" && s.nextName == "Alpha U")
    }

    @Test func tabsFollowTheLevel() throws {
        let basic = ParentTabsLogic.tabs(for: try dashboard())
        #expect(basic.map(\.tab) == [.progress, .portals, .decisions, .dates])
        #expect(basic.map(\.count) == [5, 2, 2, nil])
        let full = ParentTabsLogic.tabs(for: try dashboard(level: "full", extra: #","colleges":[],"profile":{},"essays":{"commonApp":[],"supplements":{}}"#))
        #expect(full.map(\.tab) == [.progress, .portals, .decisions, .dates, .more, .profile])
    }

    @Test func portalsPutMissingFirstAndListUnlinked() throws {
        let d = try dashboard()
        let groups = ParentTabsLogic.portals(d.progress.apps, extras: d.extras)
        #expect(groups.linked.map(\.id) == ["a2", "a3", "a4"])
        #expect(groups.unlinked.map(\.id) == ["a1", "a5"])
    }

    @Test func decisionsSplitOpenedPostedAndWaiting() throws {
        let groups = ParentTabsLogic.decisions(try dashboard().progress.apps)
        #expect(groups.decided.map(\.id) == ["a4", "a5"])
        #expect(groups.posted.map(\.id) == ["a3"])
        #expect(groups.waiting.map(\.id) == ["a2", "a1"], "a known decision date sorts before an unknown one")
        #expect(ParentTabsLogic.decisionWhen(groups.waiting[0]).hasSuffix("(est.)"))
    }

    @Test func datesMergeDeadlinesAndDecisionsAndDropPastOnes() throws {
        let rows = ParentTabsLogic.dates(try dashboard(), today: "2026-11-30")
        #expect(rows.map(\.title) == ["FAFSA check", "Alpha U EA deadline", "Beta College decision (estimated from past years)"])
    }
}
