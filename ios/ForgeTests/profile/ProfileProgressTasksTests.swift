import Foundation
import Testing
@testable import Forge

/// Mirrors letterTasks in tests/recommenders.test.cjs, plus the score-send and interview lists on the web's Progress page.
@Suite("Progress tasks")
struct ProfileProgressTasksTests {
    private func item(_ text: String, _ done: Bool) -> PortalItem {
        PortalItem(item: text, status: done ? "Received" : "Not received", date: "", done: done, optional: false)
    }

    private func app(_ id: String, _ name: String, _ deadline: String, _ checklist: [PortalItem]?) -> TrackedApplication {
        var app = PreviewData.app(id: id, name: name, status: .submitted, round: .rd, deadline: deadline)
        app.portal = checklist.map { PortalSnapshot(checkedAt: 0, ok: true, error: "", statusText: "", update: "", checklist: $0) }
        return app
    }

    private var apps: [TrackedApplication] {
        [
            app("a1", "Rice University", "2027-01-04", [item("Teacher Evaluation - Ms. Lee", true), item("Teacher Evaluation - Mr. Park", false),
                                                        item("Secondary School Report", true), item("Mid-Year Report", false)]),
            app("a2", "Tufts University", "2027-01-04", [item("Teacher Evaluation", true), item("Teacher Evaluation", false), item("School Report", false)]),
            app("a3", "MIT", "2027-01-05", [item("Application form", true)]),
            app("a4", "Emory University", "2026-12-01", nil),
        ]
    }

    private let lee = Recommendation(id: "r1", name: "Ms. Lee", type: .teacher, status: .asked, schools: ["a1", "a2", "a3", "a4", "gone"])
    private let counselor = Recommendation(id: "r3", name: "Dr. Rivera", type: .counselor, status: .submitted, schools: ["a1", "a2"])

    @Test func asksFourWeeksEarlyNudgesWithinTenDaysThanksOnceReceived() {
        let notAsked = Recommendation(id: "n", name: "Mr. Kim", type: .teacher, status: .notAsked, schools: ["a1", "a4"])
        let tasks = ProgressTasks.letterTasks([notAsked, lee, counselor], apps: apps, today: "2026-12-28")
        let ask = tasks.first { $0.kind == .ask }
        #expect(ask?.due == "2026-11-03", "four weeks before Emory on Dec 1")
        #expect(ask?.overdue == true)
        #expect(ask?.text == "Ask Mr. Kim for a letter")
        let nudges = tasks.filter { $0.kind == .nudge }.map { "\($0.recId):\($0.appId ?? "")" }
        #expect(nudges == ["r3:a2"], "no nudge from an unclear count")
        #expect(tasks.first { $0.kind == .nudge }?.text == "Tufts University doesn't show Dr. Rivera's letter yet")
        #expect(ProgressTasks.letterTasks([lee], apps: apps, today: "2026-12-01").filter { $0.kind == .nudge }.isEmpty, "not within 10 days yet")
        #expect(!tasks.contains { $0.kind == .thank }, "no thank-you while a school is missing")
        #expect(tasks.first?.kind == .ask, "soonest date first")
    }

    @Test func thanksAndSkips() {
        var done = Recommendation(id: "d", name: "Ms. Lee", type: .teacher, status: .asked, schools: ["a1"])
        #expect(ProgressTasks.letterTasks([done], apps: apps, today: "2026-12-28").filter { $0.kind == .thank }.count == 1)
        done.thankYouSent = true
        #expect(ProgressTasks.letterTasks([done], apps: apps, today: "2026-12-28").isEmpty)
        done.thankYouSent = nil
        done.status = .waived
        #expect(ProgressTasks.letterTasks([done], apps: apps, today: "2026-12-28").isEmpty)
        let coach = Recommendation(id: "s", name: "Coach Ortiz", type: .other, status: .submitted)
        #expect(ProgressTasks.letterTasks([coach], apps: apps, today: "2026-12-28").first?.kind == .thank, "submitted with no schools assigned")
    }

    @Test func closedApplicationsAreNotChased() {
        var list = apps
        list[1].stage = .admitted
        let tasks = ProgressTasks.letterTasks([counselor], apps: list, today: "2026-12-28")
        #expect(!tasks.contains { $0.kind == .nudge })
    }

    @Test func scoreSendsSkipWithdrawnAndSortByDeadline() throws {
        let plan = try (["needsScoreSend": true] as JSONValue).decode(TestingPlanView.self)
        var a = PreviewData.app(id: "a", name: "Bates", status: .inProgress, round: .rd, deadline: "2027-01-15")
        var b = PreviewData.app(id: "b", name: "Amherst", status: .inProgress, round: .rd, deadline: "")
        var c = PreviewData.app(id: "c", name: "Colby", status: .withdrawn, round: .rd, deadline: "2027-01-01")
        var d = PreviewData.app(id: "d", name: "Davidson", status: .inProgress, round: .ea, deadline: "2026-11-01")
        a.testingPlan = plan; b.testingPlan = plan; c.testingPlan = plan
        d.testingPlan = try (["needsScoreSend": false] as JSONValue).decode(TestingPlanView.self)
        #expect(ProgressTasks.scoreSends([a, b, c, d]).map(\.id) == ["a", "b"])
    }

    @Test func interviewsAheadAndThankYousOwed() throws {
        func event(_ id: String, _ date: String, time: String? = nil, done: Bool = false, thanked: Bool? = nil, kind: String = "interview") throws -> InterestEvent {
            var json: [String: JSONValue] = ["id": .string(id), "kind": .string(kind), "date": .string(date), "done": .bool(done), "createdAt": 0]
            if let time { json["time"] = .string(time) }
            if let thanked { json["thankYouSent"] = .bool(thanked) }
            return try JSONValue.object(json).decode(InterestEvent.self)
        }
        var a = PreviewData.app(id: "a", name: "Bates", status: .submitted, round: .rd, deadline: "2027-01-15")
        a.interest = [try event("1", "2027-01-10"), try event("2", "2027-01-10", time: "09:30"), try event("3", "2026-12-01"),
                      try event("4", "2026-12-02", done: true), try event("5", "2026-12-03", done: true, thanked: true),
                      try event("6", "2027-01-02", kind: "visit")]
        let (ahead, owed) = ProgressTasks.interviews([a], today: "2026-12-19")
        #expect(ahead.map(\.event.id) == ["2", "1"], "a set time sorts before no time")
        #expect(owed.map(\.event.id) == ["4"])
        #expect(ProgressTasks.time("09:30") == "9:30 AM")
        #expect(ProgressTasks.time("00:05") == "12:05 AM")
        #expect(ProgressTasks.time("15:00") == "3:00 PM")
        #expect(ProgressTasks.time(nil) == "")
    }

    @Test func dayMathRoundTrips() {
        #expect(ProgressTasks.dayNumber("2026-12-01").map { ProgressTasks.isoDay($0 - 28) } == "2026-11-03")
        #expect(ProgressTasks.dayNumber("Dec 1") == nil)
    }
}
