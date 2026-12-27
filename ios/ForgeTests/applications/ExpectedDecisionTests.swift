import Foundation
import Testing
@testable import Forge

/// Once a decision is in, its expected date is gone everywhere, even from data saved before the server dropped it.
@Suite("Expected decision date")
@MainActor
struct ExpectedDecisionTests {
    private static let date = "2099-03-26"

    private func app(_ status: AppStatus, _ state: DecisionState) -> TrackedApplication {
        var app = AppFixture.make("x", status: status, decision: state)
        app.decisionDate = KeyDate(date: Self.date, kind: "Decision", estimated: false, at: "2099-03-26T23:00:00Z")
        app.nextDate = app.decisionDate
        return app
    }

    /// Every place that shows or schedules the date, by name.
    private func shown(_ app: TrackedApplication) -> [String] {
        let agenda = ApplicationsAgenda.items(apps: [app], criticalDates: [])
        let tracker = TrackerView(revision: 1, autocheck: true, emails: true, flags: [], apps: [app])
        let snapshot = WidgetSync.snapshot(workspace: .empty, tracker: tracker)
        let timeline = TimelinePlan.build(workspace: .empty, apps: [app], extras: TimelineExtras(), today: "2026-12-26")
        return [
            app.expectedDecision == nil ? nil : "expected",
            app.upcomingDate == nil ? nil : "row",
            app.ownDecisionDate.isEmpty ? nil : "edit",
            agenda.isEmpty ? nil : "agenda",
            DecisionsRelease.releases(for: [app]).isEmpty ? nil : "release",
            snapshot.apps[0].decisionDate.isEmpty ? nil : "widget",
            WidgetAgenda.upcomingDates(snapshot).isEmpty ? nil : "widget agenda",
            timeline.months.flatMap(\.events).contains { $0.kind == .decision } ? "timeline" : nil,
        ].compactMap { $0 }
    }

    private static let everywhere = ["expected", "row", "edit", "agenda", "release", "widget", "widget agenda", "timeline"]

    @Test func waitingShowsIt() {
        #expect(shown(app(.complete, .none)) == Self.everywhere)
    }

    @Test func postedButHiddenShowsNothing() {
        #expect(shown(app(.complete, .hidden)).isEmpty)
        #expect(shown(app(.deferred, .hidden)).isEmpty)
    }

    @Test func revealedAndRecordedShowNothing() {
        #expect(shown(app(.complete, .revealed)).isEmpty)
        #expect(shown(app(.admitted, .recorded)).isEmpty)
        #expect(shown(app(.denied, .recorded)).isEmpty)
        #expect(shown(app(.waitlisted, .recorded)).isEmpty)
    }

    @Test func anOutcomeJustRecordedHereShowsNothing() {
        // The status changes on the device before the server answers with its decision state.
        #expect(shown(app(.waitlisted, .none)).isEmpty)
    }

    @Test func aDeferralKeepsItsDate() {
        #expect(shown(app(.deferred, .recorded)) == Self.everywhere)
        #expect(shown(app(.deferred, .revealed)) == Self.everywhere)
    }

    @Test func deadlinesAreUntouched() {
        var app = app(.waitlisted, .recorded)
        app.nextDate = KeyDate(date: Self.date, kind: "Deadline", estimated: false)
        #expect(app.upcomingDate?.kind == "Deadline")
    }
}
