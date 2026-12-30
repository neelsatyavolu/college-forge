import Foundation
import Testing
@testable import Forge

/// TodayPlan against the cases in tests/today-plan.test.cjs (same synthetic data, same expectations).
struct TodayPlanTests {
    static let today = "2026-12-11"
    static var app: [String: Any] { ["id": "a", "name": "Alpha College", "slug": "alpha", "stage": "working", "round": "RD", "deadline": "2027-01-01"] }
    static var college: [String: Any] { ["slug": "alpha", "name": "Alpha College", "deadline": "RD · Jan 1",
                                         "deadlines": [["plan": "RD", "date": "2027-01-01"]]] }
    static var essay: [String: Any] { ["id": "a/1", "label": "Community", "prompt": "Describe your community.", "required": true, "limit": 100] }
    static var ws: [String: Any] { ["colleges": [college], "essays": ["supplements": ["alpha": [essay]]], "essayDrafts": ["a/1": "My neighborhood"]] }

    static func merged(_ base: [String: Any], _ extra: [String: Any]) -> [String: Any] {
        base.merging(extra) { _, new in new }
    }

    static func plan(_ ws: [String: Any], _ apps: [[String: Any]], today: String = today) throws -> TodayPlan {
        let wsData = try JSONSerialization.data(withJSONObject: ws)
        let appsData = try JSONSerialization.data(withJSONObject: apps)
        let decoder = JSONDecoder()
        let extras = TimelineExtras(workspace: try decoder.decode(TimelineWorkspaceFields.self, from: wsData),
                                    apps: try decoder.decode([TimelineAppAidFlag].self, from: appsData))
        return TodayPlan.build(workspace: try decoder.decode(Workspace.self, from: wsData),
                               apps: try decoder.decode([TrackedApplication].self, from: appsData), extras: extras, today: today)
    }

    @Test func linksTheCurrentWritingStepAndReadsPlannerState() throws {
        let step = try #require(try Self.plan(Self.ws, [Self.app]).tasks.first)
        #expect(step.key == "writing:draft:a/1")
        #expect(step.destination == .essay("a/1"))
        #expect(step.action == "Continue draft")
        #expect(step.done == false)
        #expect(try Self.plan(Self.merged(Self.ws, ["plannerDone": [step.key: true]]), [Self.app]).tasks.first?.done == true)
        #expect(try Self.plan(Self.merged(Self.ws, ["essayStatus": ["a/1": "final"]]), [Self.app]).tasks.isEmpty)
        #expect(try Self.plan(Self.ws, [Self.merged(Self.app, ["stage": "waiting"])]).tasks.isEmpty)
    }

    @Test func includesOpenFollowUpsAndHidesDecisions() throws {
        let tracked = Self.merged(Self.app, [
            "stage": "waiting", "decision": ["state": "hidden"], "decisionDate": ["date": "2026-12-16"], "statusLabel": "Admitted",
            "followUps": [["id": "open", "text": "Call counselor", "due": Self.today], ["id": "done", "text": "Sent", "done": true],
                          ["id": "later", "text": "Check portal", "due": "2026-12-20"]],
        ])
        let plan = try Self.plan(Self.ws, [tracked])
        #expect(plan.tasks.map(\.followUpID) == ["open"])
        // The decision is in, so its expected date is gone; a school still waiting keeps it.
        #expect(plan.events.map(\.date) == [Self.today, "2026-12-20"])
        let waiting = try Self.plan(Self.ws, [Self.merged(tracked, ["decision": ["state": "none"]])])
        #expect(waiting.events.map(\.date) == [Self.today, "2026-12-16", "2026-12-20"])
        #expect(waiting.events[1].destination == .decisions)
        #expect(plan.applications.preview.first?.statusLabel == "Decision posted")
        #expect(!plan.events.contains { $0.title.contains("Admitted") })
        #expect(try Self.plan([:], []).tasks.isEmpty)
    }

    @Test(arguments: [(0, ["a/one", "a/two"]), (1, ["a/due0", "a/one"]), (2, ["a/due0", "a/due1"]), (3, ["a/due0", "a/due1", "a/due2"])])
    func keepsDueTasksAndFillsSpareSlotsWithTomorrow(count: Int, expected: [String]) throws {
        let due: [[String: Any]] = ["2026-12-10", Self.today, ""].enumerated().map { i, date in ["id": "due\(i)", "text": "Call \(i)", "due": date] }
        let tomorrow: [[String: Any]] = ["one", "two", "three"].map { ["id": $0, "text": $0, "due": "2026-12-12"] }
        let inactive: [[String: Any]] = ["closed", "denied"].map { ["id": $0, "name": $0, "stage": $0, "followUps": due] }
        let tracked = Self.merged(Self.app, ["followUps": tomorrow + Array(due.prefix(count))])
        let plan = try Self.plan(Self.ws, [tracked] + inactive)
        #expect(plan.active == ["a"])
        #expect(plan.tasks.map(\.key) == ["writing:draft:a/1"] + expected)
    }

    @Test(arguments: [("2026-12-10", 3), ("2026-12-11", 3), ("2026-12-12", 2), ("2026-12-13", 1)])
    func suggestsOneStepPerEssayThroughSunday(day: String, count: Int) throws {
        let alpha: [[String: Any]] = (1...4).map { Self.merged(Self.essay, ["id": "e\($0)", "limit": 50]) }
        let data: [String: Any] = ["colleges": [Self.college], "essays": ["supplements": ["alpha": alpha]]]
        let plan = try Self.plan(data, [Self.app], today: day)
        #expect(plan.tasks.map(\.key) == Array(["writing:outline:e1", "writing:outline:e2", "writing:outline:e3"].prefix(count)))
        #expect(plan.events.filter { $0.destination == .essay("e4") }.map(\.action) == ["Open outline", "Continue draft", "Review"])
    }

    @Test func linksRoundsDecisionsScholarshipsAndMilestones() throws {
        let deadlines: [[String: Any]] = [["plan": "EA", "date": "2026-12-14"], ["plan": "RD", "date": "2027-01-01", "projectedFrom": "2026-01-01"]]
        let data: [String: Any] = [
            "colleges": [Self.merged(Self.college, ["deadlines": deadlines])],
            "criticalDates": [["date": Self.today, "label": "Meet counselor"]],
            "scholarships": [["id": "s1", "status": "in_progress", "name": "Merit", "deadline": "2026-12-15"]],
        ]
        let tracked = Self.merged(Self.app, ["id": "a/b", "decisionDate": ["date": "2027-03-25", "estimated": true]])
        let events = try Self.plan(data, [tracked]).events
        #expect(events.map(\.title) == ["Meet counselor", "Scholarship: Merit", "Application due (est.)", "Estimated decision"])
        #expect(events.map(\.destination) == [.timeline(.dates), .recsAndAid, .application("a/b"), .decisions])
        #expect(TodayPlan.nextEvents(events, from: Self.today) == Array(events.prefix(3)))
        #expect(TodayPlan.nextEvents(events, from: "2026-12-15") == Array(events.dropFirst()))
        #expect(TodayPlan.nextEvents(events, from: "2026-12-16") == Array(events.dropFirst(2)))
    }

    @Test func previewsUnsubmittedSoonestFirst() throws {
        let apps: [[String: Any]] = [
            Self.merged(Self.app, ["id": "x", "name": "Sent U", "stage": "waiting", "deadline": "2026-11-01"]),
            Self.merged(Self.app, ["id": "y", "name": "Later U", "deadline": ""]),
            Self.merged(Self.app, ["id": "z", "name": "Soon U", "deadline": "2026-12-20"]),
        ]
        let summary = try Self.plan([:], apps).applications
        #expect(summary.preview.map(\.id) == ["z", "y", "x"])
        #expect(summary.submitted == 1)
        #expect(summary.total == 3)
    }

    /// An application saved by full name only still keeps its dates when the college goes by a short name.
    @Test func matchesAnApplicationWithoutASlugToACollegeWithAShortName() throws {
        let college = Self.merged(Self.college, ["short": "Alpha"])
        var tracked = Self.app
        tracked["slug"] = nil
        let plan = try Self.plan(Self.merged(Self.ws, ["colleges": [college]]), [tracked])
        #expect(plan.events.first { $0.kind == .deadline }?.appID == "a")
    }
}
