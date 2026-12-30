import Foundation
import Testing
@testable import Forge

/// The season line on Today (SeasonLine in public/hub/Today.jsx).
struct SeasonLineTests {
    static let today = "2026-12-11"

    private func item(_ app: String?, _ date: String, _ kind: TimelineEvent.Kind) -> TodayItem {
        TodayItem(key: "\(app ?? "")/\(date)", date: date, title: "Due", destination: .application(app ?? ""), appID: app, school: app, kind: kind)
    }

    private func apps(_ json: [[String: Any]]) throws -> [TrackedApplication] {
        try JSONDecoder().decode([TrackedApplication].self, from: JSONSerialization.data(withJSONObject: json))
    }

    @Test func splitsDeadlinesFromDecisionsAndDropsEverythingElse() throws {
        let line = try #require(SeasonLineModel(events: [
            item("a", "2027-01-01", .deadline), item("b", "2027-03-20", .decision),
            item("c", "2026-12-01", .deadline), item("d", "2027-01-05", .task), item(nil, "2027-01-06", .deadline),
        ], today: Self.today))
        #expect(line.deadlines.map(\.item.appID) == ["a"])
        #expect(line.deadlines.map(\.day) == [21])
        #expect(line.decisions.map(\.item.appID) == ["b"])
        #expect(line.span == 105)
        #expect(line.months.map(\.label) == ["Jan", "Feb", "Mar"])
    }

    @Test func coversAtLeastEightWeeksAndIsAbsentWithNoDates() {
        #expect(SeasonLineModel(events: [item("a", "2026-12-12", .deadline)], today: Self.today)?.span == SeasonLineModel.minDays)
        #expect(SeasonLineModel(events: [], today: Self.today) == nil)
        #expect(SeasonLineModel(events: [item("a", "2026-12-10", .deadline)], today: Self.today) == nil)
    }

    @Test func usesAnApplicationsOwnDeadlineWhenNoRoundDateIsKnown() throws {
        let tracked = try apps([
            ["id": "a", "name": "Alpha College", "stage": "working", "deadline": "2027-02-01"],
            ["id": "b", "name": "Beta College", "stage": "working", "deadline": "2027-01-15"],
            ["id": "c", "name": "Gamma College", "stage": "waiting", "deadline": "2027-01-20"],
        ])
        let line = try #require(SeasonLineModel(events: [item("b", "2027-01-10", .deadline)], apps: tracked, today: Self.today))
        // Beta's dated round wins, Gamma is already sent, and Alpha falls back to its own deadline.
        #expect(line.deadlines.map(\.item.appID) == ["b", "a"])
        #expect(line.deadlines.map(\.item.date) == ["2027-01-10", "2027-02-01"])
    }

    @Test func nearbyDatesShareAStack() {
        let marks = [0, 2, 40].map { SeasonLineModel.Mark(item: item("\($0)", Self.today, .deadline), day: $0) }
        let stacks = SeasonLineModel.stacks(marks, span: 56, width: 340, logo: 28)
        #expect(stacks.map(\.marks.count) == [2, 1])
        #expect(SeasonLineModel.stacks(marks, span: 56, width: 0, logo: 28).isEmpty)
    }
}
