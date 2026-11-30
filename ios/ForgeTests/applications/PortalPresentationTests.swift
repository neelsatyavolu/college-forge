import Foundation
import Testing
@testable import Forge

@Suite("Portal checklist with items not due yet")
struct PortalChecklistNotDueTests {
    private func item(_ name: String, done: Bool = false, optional: Bool = false) -> PortalItem {
        PortalItem(item: name, status: done ? "Received" : "Awaiting", date: "", done: done, optional: optional)
    }

    @Test func notDueItemsFollowMissingAndLeadTheRest() {
        let checklist = [item("School Report", done: true), item("Senior Grades"), item("Counselor rec"), item("Interview", optional: true)]
        let rows = PortalChecklistOrder.rows(checklist: checklist, missing: ["Counselor rec"], notDueYet: ["Senior Grades"], decisionHidden: false)
        #expect(rows.map(\.item.item) == ["Counselor rec", "Senior Grades", "School Report", "Interview"])
        #expect(rows.map(\.missing) == [true, false, false, false])
        #expect(rows.map(\.notDueYet) == [false, true, false, false])
    }

    @Test func receivedItemIsNeverNotDue() {
        let rows = PortalChecklistOrder.rows(checklist: [item("Senior Grades", done: true)], missing: [], notDueYet: ["Senior Grades"], decisionHidden: false)
        #expect(rows.map(\.notDueYet) == [false])
    }

    @Test func hiddenDecisionListsNotDueNamesAfterMissing() {
        let rows = PortalChecklistOrder.rows(checklist: [], missing: ["Counselor rec"], notDueYet: ["Mid-year report"], decisionHidden: true)
        #expect(rows.map(\.item.item) == ["Counselor rec", "Mid-year report"])
        #expect(rows.map(\.notDueYet) == [false, true])
    }
}

@Suite("Portal presentation")
struct PortalPresentationTests {
    private func portal(ok: Bool = true, error: String = "", code: String? = nil, checklist: [PortalItem] = []) -> PortalSnapshot {
        PortalSnapshot(checkedAt: 0, ok: ok, error: error, statusText: "", update: "", checklist: checklist, code: code)
    }

    @Test func notDueSummaryCountsRequiredItems() {
        var app = AppFixture.make("a")
        app.portal = portal(checklist: [
            PortalItem(item: "School Report", status: "", date: "", done: true, optional: false),
            PortalItem(item: "Senior Grades", status: "", date: "", done: false, optional: false),
            PortalItem(item: "Interview", status: "", date: "", done: false, optional: true),
        ])
        #expect(PortalPresentation.notDueSummary(app) == nil)
        app.notDueYet = ["Senior Grades"]
        #expect(PortalPresentation.notDueSummary(app) == "1 of 2 received · mid-year not due yet")
        app.missing = ["Counselor rec"]
        #expect(PortalPresentation.notDueSummary(app) == nil)
        #expect(PortalPresentation.notDueLine(["Senior Grades"]) == "Senior Grades · not due until Jan 5")
        #expect(PortalPresentation.notDueLine([]) == nil)
    }

    @Test func loginProblemsOfferUpdateLoginAndDropTheServiceHint() {
        let failed = portal(ok: false, error: "The username or password was wrong. Update the login on this school’s page.", code: "signin")
        #expect(PortalPresentation.isLoginProblem(failed))
        #expect(PortalPresentation.errorText(failed) == "The username or password was wrong.")
        #expect(PortalPresentation.isLoginProblem(portal(ok: false, error: "Duo push", code: "mfa")))
        #expect(PortalPresentation.isLoginProblem(portal(ok: false, error: "SSO", code: "sso")))

        let down = portal(ok: false, error: "The portal is down. Update the login on this school's page.", code: "unreachable")
        #expect(!PortalPresentation.isLoginProblem(down))
        #expect(PortalPresentation.errorText(down) == down.error)
        #expect(!PortalPresentation.isLoginProblem(portal(ok: false, error: "x")))
        #expect(!PortalPresentation.isLoginProblem(portal(ok: true, code: "signin")))
    }

    @Test func hasPortalNeedsAPasswordACheckOrAPostedDecision() {
        var app = AppFixture.make("a")
        app.login = nil
        #expect(!PortalPresentation.hasPortal(app))
        app.login = PortalLogin(username: "student@example.com", hasPassword: false, source: nil)
        #expect(!PortalPresentation.hasPortal(app))
        app.login?.hasPassword = true
        #expect(PortalPresentation.hasPortal(app))
        #expect(PortalPresentation.hasPortal(AppFixture.make("b", portalOK: true)))
        #expect(PortalPresentation.hasPortal(AppFixture.make("c", decision: .hidden)))
    }

    @Test func majorComesFromTheShortlistEntry() throws {
        let colleges = try JSONDecoder().decode([College].self, from: Data(#"""
            [{"slug":"nyu","name":"New York University","major":" Journalism (CAS) "},{"slug":"emory","name":"Emory University","major":""}]
            """#.utf8))
        var app = AppFixture.make("a")
        app.slug = "nyu"
        #expect(PortalPresentation.major(for: app, in: colleges) == "Journalism (CAS)")
        app.slug = "emory"
        #expect(PortalPresentation.major(for: app, in: colleges) == nil)
        app.slug = nil
        #expect(PortalPresentation.major(for: app, in: colleges) == nil)
    }
}

@Suite("Find a school")
struct SchoolMatchTests {
    @Test func matchesNamesIgnoringCaseAccentsAndPunctuation() {
        #expect(SchoolSearch.matches(name: "Université de Montréal", query: "universite"))
        #expect(SchoolSearch.matches(name: "St. John's University", query: "johns"))
        #expect(SchoolSearch.matches(name: "Emory University", query: "EMORY"))
        #expect(SchoolSearch.matches(name: "Emory University", query: "  "))
        #expect(!SchoolSearch.matches(name: "Emory University", query: "rice"))
    }

    @Test func matchesInitials() {
        #expect(SchoolSearch.matches(name: "University of California, Los Angeles", query: "UCLA"))
        #expect(SchoolSearch.matches(name: "New York University", query: "nyu"))
        #expect(SchoolSearch.matches(name: "University of Southern California", query: "usc"))
        #expect(SchoolSearch.matches(name: "New York University", query: "ny"))
        #expect(!SchoolSearch.matches(name: "New York University", query: "yu"))
        // A query with a space only matches by name.
        #expect(!SchoolSearch.matches(name: "New York University", query: "n y"))
    }
}

@Suite("Tracker fields added for portals")
struct TrackerPortalFieldsDecodingTests {
    @Test func decodesNotDueYetCodeAndHowToLogIn() throws {
        let json = #"""
        {"id":"a1","name":"Synthetic University","notDueYet":["Senior Grades"],"howToLogIn":"Sign in with your NetID.",
         "portal":{"checkedAt":1,"ok":false,"error":"Wrong password","code":"signin","statusText":"","update":"","checklist":[]}}
        """#
        let app = try JSONDecoder().decode(TrackedApplication.self, from: Data(json.utf8))
        #expect(app.notDueYet == ["Senior Grades"])
        #expect(app.howToLogIn == "Sign in with your NetID.")
        #expect(app.portal?.code == "signin")
    }

    @Test func olderServersDecodeWithDefaults() throws {
        let json = #"{"id":"a1","name":"Synthetic University","howToLogIn":"","portal":{"checkedAt":1,"ok":true,"error":"","statusText":"","update":"","checklist":[]}}"#
        let app = try JSONDecoder().decode(TrackedApplication.self, from: Data(json.utf8))
        #expect(app.notDueYet.isEmpty)
        #expect(app.howToLogIn == nil)
        #expect(app.portal?.code == nil)
    }
}

@Suite("Still waiting order")
struct StillWaitingOrderTests {
    @Test func soonestExpectedDecisionFirstUndatedLast() {
        func waiting(_ id: String, _ name: String, decision: String?) -> TrackedApplication {
            var app = AppFixture.make(id, name: name, status: .submitted)
            app.decisionDate = decision.map { KeyDate(date: $0, kind: "Decision", estimated: false) }
            // A next date that disagrees, so the test shows the decision date is what sorts.
            app.nextDate = KeyDate(date: "2026-12-01", kind: "Follow-up", estimated: false)
            return app
        }
        let apps = [waiting("1", "Beta", decision: nil), waiting("2", "Alpha", decision: "2027-03-28"), waiting("3", "Gamma", decision: "2026-12-15"), waiting("4", "Aardvark", decision: nil)]
        #expect(DecisionLogic.sections(apps).waiting.map(\.name) == ["Gamma", "Alpha", "Aardvark", "Beta"])
    }
}
