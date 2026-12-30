import Foundation
import Testing
@testable import Forge

@Suite("Decisions release countdown")
struct DecisionsCountdownTests {
    private let now = Date(timeIntervalSince1970: 1_800_000_000)

    private func waiting(_ id: String, login: Bool = true) -> TrackedApplication {
        var app = AppFixture.make(id, name: "School \(id)", status: .submitted)
        if login { app.login = PortalLogin(username: "student@example.com", hasPassword: true, source: nil) }
        return app
    }

    @Test func clockFormats() {
        #expect(DecisionCountdown.clock(3 * 3600 + 7 * 60 + 9) == "03:07:09")
        #expect(DecisionCountdown.clock(0.2) == "00:00:01")
        #expect(DecisionCountdown.clock(-40) == "00:00:00")
        #expect(DecisionCountdown.clock(12 * 3600) == "12:00:00")
        #expect(DecisionCountdown.shortWait(25) == "0:25")
        #expect(DecisionCountdown.shortWait(90) == "1:30")
    }

    @Test func joinsNames() {
        #expect(DecisionCountdown.joinNames(["A"]) == "A")
        #expect(DecisionCountdown.joinNames(["A", "B"]) == "A and B")
        #expect(DecisionCountdown.joinNames(["A", "B", "C"]) == "A, B and C")
    }

    @Test func groupsOnlyReleasesInTheWindow() {
        let apps = ["soon", "same", "far", "past", "justOut", "noTime"].map { waiting($0) }
        let releases: [String: DecisionsRelease] = [
            "soon": .init(at: now.addingTimeInterval(3600)),
            "same": .init(at: now.addingTimeInterval(3600)),
            "far": .init(at: now.addingTimeInterval(13 * 3600)),
            "past": .init(at: now.addingTimeInterval(-31 * 60)),
            "justOut": .init(at: now.addingTimeInterval(-60)),
            "noTime": .init(at: nil),
        ]
        let groups = DecisionCountdown.groups(apps, releases: releases, now: now)
        #expect(groups.map { $0.apps.map(\.id) } == [["justOut"], ["soon", "same"]])
    }

    @Test func firstCheckTiming() {
        let at = now
        #expect(DecisionCountdown.due(at: at, run: nil, watched: true) == at.addingTimeInterval(5))
        #expect(DecisionCountdown.due(at: at, run: nil, watched: false) == at.addingTimeInterval(90))
        let run = DecisionCountdown.Run(tries: 1, nextAt: at.addingTimeInterval(30))
        #expect(DecisionCountdown.due(at: at, run: run, watched: true) == at.addingTimeInterval(30))
    }

    @Test func statusWording() {
        let one = DecisionCountdown.Group(at: now.addingTimeInterval(600), apps: [waiting("a")])
        #expect(DecisionCountdown.status(group: one, now: now, run: nil, watched: true, when: "4:00 PM PDT")
            == "Out at 4:00 PM PDT. Forge checks the portal the moment it ends.")
        let two = DecisionCountdown.Group(at: now.addingTimeInterval(600), apps: [waiting("a"), waiting("b")])
        #expect(DecisionCountdown.status(group: two, now: now, run: nil, watched: true, when: "4:00 PM PDT")
            == "Out at 4:00 PM PDT. Forge checks these portals the moment it ends.")
        let noLogin = DecisionCountdown.Group(at: now.addingTimeInterval(600), apps: [waiting("a", login: false)])
        #expect(DecisionCountdown.status(group: noLogin, now: now, run: nil, watched: true, when: "4:00 PM PDT")
            == "Out at 4:00 PM PDT. Save a portal login to have Forge check it then.")

        let out = DecisionCountdown.Group(at: now.addingTimeInterval(-10), apps: [waiting("a")])
        let outNoLogin = DecisionCountdown.Group(at: now.addingTimeInterval(-10), apps: [waiting("a", login: false)])
        #expect(DecisionCountdown.status(group: outNoLogin, now: now, run: nil, watched: true, when: "") == "Out now. Open the portal to see it.")
        #expect(DecisionCountdown.status(group: out, now: now, run: nil, watched: true, when: "") == "Checking the portals…")
        #expect(DecisionCountdown.status(group: out, now: now, run: nil, watched: false, when: "") == "Out now. Forge is about to check.")
        #expect(DecisionCountdown.status(group: out, now: now, run: .init(checking: true, tries: 2), watched: true, when: "") == "Checking again…")
        let next = now.addingTimeInterval(25)
        #expect(DecisionCountdown.status(group: out, now: now, run: .init(tries: 1, nextAt: next), watched: true, when: "")
            == "Nothing posted yet. Checking again in 0:25.")
        #expect(DecisionCountdown.status(group: out, now: now, run: .init(tries: 1, nextAt: next, failed: ["A", "B"]), watched: true, when: "")
            == "Couldn't read A and B. Checking again in 0:25.")
        #expect(DecisionCountdown.status(group: out, now: now, run: .init(tries: 1, nextAt: next, error: "Offline."), watched: true, when: "")
            == "Offline. Checking again in 0:25.")
    }

    @Test func failedChecks() {
        var ok = AppFixture.make("ok", name: "Ok", portalOK: true)
        ok.portal?.checkedAt = 100
        var stale = AppFixture.make("stale", name: "Stale", portalOK: true)
        stale.portal?.checkedAt = 100
        stale.lastFailure = PortalFailure(at: 200, error: "Timed out")
        let none = AppFixture.make("none", name: "None")
        let bad = AppFixture.make("bad", name: "Bad", portalOK: false)
        #expect(DecisionCountdown.failedNames([ok, stale, none, bad]) == ["Stale", "None", "Bad"])
    }

    @Test func releaseInstantParses() {
        #expect(DecisionsRelease.instant("2027-03-26T23:00:00Z") == Date(timeIntervalSince1970: 1_806_102_000))
        #expect(DecisionsRelease.instant("soon") == nil)
    }
}

@Suite("Decisions list text")
struct DecisionsTextTests {
    @Test func expectationBasis() {
        var app = AppFixture.make("a", status: .submitted)
        #expect(DecisionLogic.expectation(app) == "No decision date yet")
        app.decisionDate = KeyDate(date: "2027-03-28", kind: "Decision", estimated: true)
        #expect(DecisionLogic.expectation(app).hasSuffix(", going by last year"))
        app.decisionDate = KeyDate(date: "2027-03-28", kind: "Decision", estimated: false)
        #expect(DecisionLogic.expectation(app, release: .init(at: nil, projected: true)).hasSuffix(", projected from past years"))
        app.status = .deferred
        #expect(DecisionLogic.waitingLine(app).hasPrefix("Deferred to Regular Decision · Expected "))
    }

    @Test func waitingSortsByReleaseTime() {
        func waiting(_ id: String, _ date: String, at: String?) -> TrackedApplication {
            var app = AppFixture.make(id, status: .deferred)
            app.decisionDate = KeyDate(date: date, kind: "Decision", estimated: false, at: at)
            return app
        }
        let s = DecisionLogic.sections([
            waiting("a-untimed", "2027-03-19", at: nil),
            waiting("b-late", "2027-03-19", at: "2027-03-20T00:00:00Z"),
            waiting("c-early", "2027-03-19", at: "2027-03-19T21:00:00Z"),
            waiting("d-before", "2027-03-18", at: nil),
        ])
        #expect(s.waiting.map(\.id) == ["d-before", "c-early", "b-late", "a-untimed"])
    }

    @Test func deferredWaitsAgain() {
        let deferred = AppFixture.make("d", status: .deferred, decision: .recorded)
        let s = DecisionLogic.sections([deferred])
        #expect(s.known.map(\.id) == ["d"])
        #expect(s.waiting.map(\.id) == ["d"])
    }

    @Test func researchable() {
        #expect(DecisionLogic.researchable([AppFixture.make("a", status: .inProgress)]))
        #expect(DecisionLogic.researchable([AppFixture.make("a", status: .deferred, decision: .recorded)]))
        #expect(!DecisionLogic.researchable([AppFixture.make("a", status: .admitted, decision: .recorded)]))
    }

    @Test func foldTitle() {
        #expect(LetterAwardsList.foldTitle(1) == "1 scholarship in the letter")
        #expect(LetterAwardsList.foldTitle(3) == "3 scholarships in the letter")
    }

    @Test func aidOfferBody() throws {
        var draft = DecisionsAidOfferDraft(AidOffer(costOfAttendance: 80000, grants: nil, loans: 5500, workStudy: nil, notes: nil, updatedAt: 1))
        draft.grants = "  $12,000 "
        #expect(draft.fields == ["costOfAttendance": "80000", "grants": "$12,000", "loans": "5500"])

        let save = try JSONSerialization.jsonObject(with: JSONEncoder().encode(DecisionsAidOfferUpdate(id: "x", offer: ["loans": "5500"]))) as? [String: Any]
        #expect(save?["action"] as? String == "update")
        #expect((save?["edit"] as? [String: Any])?["aidOffer"] as? [String: String] == ["loans": "5500"])

        let remove = try JSONSerialization.jsonObject(with: JSONEncoder().encode(DecisionsAidOfferUpdate(id: "x", offer: nil))) as? [String: Any]
        let edit = remove?["edit"] as? [String: Any]
        #expect(edit?.keys.contains("aidOffer") == true)
        #expect(edit?["aidOffer"] is NSNull)
    }

    @Test func onlyTheServersOwnReadingAnnouncesAnAdmission() {
        #expect(DecisionLogic.isConfirmedAdmission(DecisionView(state: .revealed, result: .admitted, hasServerResult: true)))
        #expect(!DecisionLogic.isConfirmedAdmission(DecisionView(state: .revealed, portalText: "Congratulations", hasServerResult: false)))
        #expect(!DecisionLogic.isConfirmedAdmission(DecisionView(state: .revealed, result: nil, hasServerResult: true)))
        #expect(!DecisionLogic.isConfirmedAdmission(DecisionView(state: .hidden, result: .admitted, hasServerResult: true)))
        #expect(!DecisionLogic.isConfirmedAdmission(DecisionView(state: .revealed, result: .denied, hasServerResult: true)))
    }

    @Test(arguments: ["We regret that we cannot admit you.", "We are unable to admit you this year", "We can’t offer you a place", "We are not able to accept your application"])
    func aRejectionIsNeverGuessedAsAnAdmission(_ words: String) {
        #expect(DecisionLogic.guess(words) == .denied)
    }
}
