import Foundation
import Testing
@testable import Forge

@Suite("More calendar options")
struct MoreCalendarPrefsTests {
    @Test func decodesLinkAndPrefs() throws {
        let json = """
        {"success":true,"data":{"https":"https://forge.example/api/calendar/tok","webcal":"webcal://forge.example/api/calendar/tok","createdAt":1700000000000},
        "prefs":{"include":{"deadlines":true,"scholarships":false},"titles":"type-first","names":"short","deadlineReminderDays":7,"decisionAlertMinutes":-1},"error":null}
        """
        let r = try JSONDecoder().decode(MoreCalendarReply.self, from: Data(json.utf8))
        #expect(r.data?.webcal.hasPrefix("webcal://") == true)
        let p = try #require(r.prefs)
        #expect(p.titles == "type-first")
        #expect(p.names == "short")
        #expect(p.deadlineReminderDays == 7)
        #expect(p.decisionAlertMinutes == -1)
        #expect(!p.includes("scholarships"))
        // Kinds the server left out fall back to on, as DEFAULT_CALENDAR_PREFS does.
        #expect(p.includes("interest"))
        #expect(p.include.count == MoreCalendarPrefs.kinds.count)
    }

    @Test func noLinkStillCarriesPrefs() throws {
        let r = try JSONDecoder().decode(MoreCalendarReply.self, from: Data(#"{"success":true,"data":null,"prefs":{}}"#.utf8))
        #expect(r.data == nil)
        #expect(r.prefs == .defaults)
    }

    @Test func reminderSentenceFollowsTheChoice() {
        var p = MoreCalendarPrefs.defaults
        #expect(p.reminderSentence == "Application deadlines get a reminder 3 days before.")
        p.deadlineReminderDays = 14
        #expect(p.reminderSentence == "Application deadlines get a reminder 2 weeks before.")
        p.deadlineReminderDays = 0
        #expect(p.reminderSentence == "Application deadlines have no reminder.")
    }

    @Test func optionsMatchTheServerLists() {
        #expect(MoreCalendarPrefs.kinds.map(\.key) == ["deadlines", "decisions", "estimatedDecisions", "followUps", "interest", "milestones", "shortlist", "scholarships", "recommendations"])
        #expect(MoreCalendarPrefs.reminderOptions.map(\.value) == [0, 1, 3, 7, 14])
        #expect(MoreCalendarPrefs.alertOptions.map(\.value) == [-1, 0, 15, 60])
    }
}
