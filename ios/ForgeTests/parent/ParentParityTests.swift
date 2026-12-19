import Foundation
import Testing
@testable import Forge

/// Web parity for the parent, counselor and writing coach views (public/hub/ParentDashboard.jsx, ParentTabs.jsx,
/// CoachEssays.jsx), over synthetic replies.
@Suite("Parent parity")
struct ParentParityTests {
    private func decode<T: Decodable>(_ type: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(type, from: Data(json.utf8))
    }

    private func standard(apps: String, extra: String = "") throws -> ParentDashboardData {
        try decode(ParentDashboardData.self, """
        {"level":"standard","levelLabel":"Standard","levelSummary":"apps","student":{"name":"Sam Student","cycle":"Fall 2027"},
         "progress":{"flags":[{"id":"f1","text":"Send test scores","scope":""}],"apps":[\(apps)]},
         "criticalDates":[],"colleges":[] \(extra)}
        """)
    }

    // MARK: Needs attention and dates

    @Test func attentionPutsDueItemsFirstThenPortalsThenUndatedThenLater() throws {
        let d = try standard(apps: """
          {"id":"late","name":"Late U","status":"in_progress","stage":"working","round":"RD","deadline":"2026-11-01","submittedAt":"",
           "decision":{"state":"none"},"missing":[],"followUps":[]},
          {"id":"wait","name":"Wait College","status":"complete","stage":"waiting","round":"EA","deadline":"2026-11-01","submittedAt":"2026-10-01",
           "decision":{"state":"none"},"missing":["Transcript"],
           "followUps":[{"id":"u1","text":"Call admissions","due":"2027-01-10"},{"id":"u2","text":"Email the coach","due":""}]}
        """)
        let rows = ParentPlan(d, today: "2026-12-01").attention
        #expect(rows.map(\.title) == ["Application deadline passed", "Transcript", "Email the coach", "Send test scores", "Call admissions"])
        #expect(rows.map(\.tab) == [.progress, .portals, .progress, .progress, .progress])
        #expect(rows.map(\.actionLabel) == ["Progress", "Checklist", "Follow-ups", "Progress", "Follow-ups"])
        #expect(rows[3].app == nil && rows[3].detail == "Flagged")
    }

    @Test func datesSkipFinishedScholarshipsLettersAndIgnoredAid() throws {
        let d = try standard(apps: "", extra: """
        ,"scholarships":[{"id":"s1","name":"Open award","deadline":"2027-02-01","status":"researching"},
                         {"id":"s2","name":"Won award","deadline":"2027-02-02","status":"won"}],
         "recommendations":[{"id":"r1","name":"Ms. Lee","type":"teacher","status":"asked","deadline":"2027-01-05"},
                            {"id":"r2","name":"Mr. Day","type":"teacher","status":"submitted","deadline":"2027-01-06"}],
         "aidBySchool":[{"appId":"x","name":"Aid U","ignoreAid":false,"css":"required","idoc":true,
                          "deadlines":[{"plan":"CSS Profile","date":"2027-01-15","kind":"aid"},{"plan":"Merit","date":"2027-01-16","kind":"scholarship"}],"followUps":[]},
                        {"appId":"y","name":"Skip U","ignoreAid":true,"css":"unknown","idoc":false,
                          "deadlines":[{"plan":"FAFSA","date":"2027-01-20","kind":"aid"}],"followUps":[]}]
        """)
        let rows = ParentPlan(d, today: "2026-12-01").dates
        #expect(rows.map(\.title) == ["Recommendation due", "CSS Profile", "Open award"])
        #expect(rows.map(\.detail) == ["Ms. Lee", "Aid U", "Scholarship deadline"])
    }

    @Test func aRevealedReleaseTimeLandsOnItsLocalDay() throws {
        let d = try standard(apps: """
          {"id":"w","name":"Wait College","status":"deferred","stage":"waiting","round":"EA","deadline":"","submittedAt":"2026-10-01",
           "decision":{"state":"recorded"},"decisionDate":{"date":"2027-03-20","kind":"Decision","estimated":false,"projected":true,"at":"2027-03-20T23:00:00Z"},
           "missing":[],"followUps":[]}
        """)
        let row = try #require(ParentPlan(d, today: "2026-12-01").dates.first)
        let instant = try Date("2027-03-20T23:00:00Z", strategy: .iso8601)
        #expect(row.date == ForgeDates.iso(instant))
        #expect(row.title.hasPrefix("Regular Decision · estimated · "), "deferred reads as Regular Decision; projected counts as estimated")
        #expect(d.extras["w"]?.decisionProjected == true)
    }

    @Test func outcomeMatchesTheWeb() throws {
        let d = try standard(apps: """
          {"id":"h","name":"H","status":"admitted","stage":"admitted","decision":{"state":"hidden"},"missing":[],"followUps":[]},
          {"id":"w","name":"W","status":"withdrawn","stage":"closed","decision":{"state":"none"},"missing":[],"followUps":[]},
          {"id":"o","name":"O","status":"complete","stage":"waiting","decision":{"state":"revealed","portalText":"Update"},"missing":[],"followUps":[]}
        """)
        let apps = d.progress.apps
        #expect(ParentTabsLogic.outcome(apps[0]) == nil, "a posted decision stays private even if a status says otherwise")
        #expect(ParentTabsLogic.outcome(apps[1]) == nil)
        #expect(ParentTabsLogic.outcome(apps[2])?.label == "Decision opened")
    }

    // MARK: Standard and Full extras

    @Test func aidBySchoolAndACTDecode() throws {
        let d = try standard(apps: "", extra: """
        ,"financialAid":{"fafsaStatus":"submitted","cssStatus":"in_progress","idocStatus":"not_started"},
         "aidBySchool":[{"appId":"x","name":"Aid U","ignoreAid":false,"css":"unknown","idoc":true,"deadlines":[{"plan":"CSS Profile","date":"2027-01-15","kind":"aid"}]}],
         "profile":{"intended":"Biology","testing":{"sat":"1500","act":"34"}}
        """)
        let school = try #require(d.aidBySchool?.first)
        #expect(ParentAidForms.forms(school) == "CSS Profile: check the school's aid page · IDOC")
        #expect(ParentAidForms.nextAidDeadline(school, today: "2026-12-01")?.date == "2027-01-15")
        #expect(ParentAidForms.nextAidDeadline(school, today: "2027-02-01") == nil)
        #expect(d.financialAid?.idocStatus == .notStarted)
        #expect(d.act == "34")
        let basic = try standard(apps: "")
        #expect(basic.aidBySchool == nil && basic.act == nil)
    }

    @Test func aidFormsWording() throws {
        let rows = try decode([AidSchool].self, """
        [{"appId":"a","name":"A","ignoreAid":true,"css":"required","idoc":true},
         {"appId":"b","name":"B","ignoreAid":false,"css":"not_required","idoc":false},
         {"appId":"c","name":"C","ignoreAid":false,"css":"required","idoc":false}]
        """)
        #expect(rows.map(ParentAidForms.forms) == ["Not applying for aid", "CSS Profile not required", "CSS Profile"])
    }

    // MARK: Roster

    private func roster() throws -> [ParentStudent] {
        try decode(ParentStudentList.self, """
        {"students":[
          {"id":"1","name":"Casey Park","role":"parent","level":"basic","summary":{"attention":0,"next":{"date":"2027-01-02","title":"x"}}},
          {"id":"2","name":"Alex Kim","role":"counselor","level":"full","summary":{"attention":3}},
          {"id":"3","name":"Blair Ng","role":"coach","level":"essays","summary":{"attention":0,"next":{"date":"2026-12-20","title":"y"}}}
        ]}
        """).students
    }

    @Test func rosterSortsLikeTheWeb() throws {
        let s = try roster()
        #expect(ParentRosterSort.shown(s, query: "", by: .attention).map(\.id) == ["2", "3", "1"])
        #expect(ParentRosterSort.shown(s, query: "", by: .next).map(\.id) == ["3", "1", "2"], "no next date sorts last")
        #expect(ParentRosterSort.shown(s, query: "", by: .name).map(\.id) == ["2", "3", "1"])
        #expect(ParentRosterSort.shown(s, query: " park ", by: .name).map(\.id) == ["1"])
        #expect(s[2].isCoach && s[2].roleLabel == "Writing coach" && s[1].roleLabel == "Counselor")
    }

    // MARK: Writing coach

    @Test func coachViewGroupsEssaysAndCountsComments() throws {
        let d = try decode(ParentCoachData.self, """
        {"level":"essays","role":"coach","student":{"name":"Sam","cycle":"Fall 2027"},
         "essays":{"commonApp":[{"id":"ca","label":"Personal essay","prompt":"P","limit":650,"unit":"words"}],
                   "supplements":{"test-u":[{"id":"t1","label":"Why us","prompt":"Q","limit":200,"unit":"characters"}],"empty-u":[]}},
         "schools":[{"slug":"test-u","name":"Test U"},{"slug":"empty-u","name":"Empty U"}],
         "essayDrafts":{"ca":"one two three","t1":"hello"},"essayStatus":{"t1":"final"},
         "notes":[{"id":"n1","body":"Nice start","author":"Coach","createdAt":1,"essayId":"ca","mine":true}]}
        """)
        #expect(d.groups.map(\.title) == ["Common App", "Test U"], "a school with no essays drops out")
        let ca = d.groups[0].items[0], t1 = d.groups[1].items[0]
        #expect(ca.length(of: d.draft(ca)) == 3 && t1.length(of: d.draft(t1)) == 5)
        #expect(d.statusLabel(ca) == "Draft" && d.statusLabel(t1) == "Final")
        #expect(d.comments(on: ca).count == 1 && d.comments(on: t1).isEmpty)
        let empty = try decode(ParentCoachData.self, #"{"student":{"name":"","cycle":""}}"#)
        #expect(empty.groups.isEmpty && empty.name == "Your student")
        #expect(empty.statusLabel(ca) == "", "no draft, no status")
    }
}
