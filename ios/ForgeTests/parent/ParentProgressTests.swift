import Foundation
import Testing
@testable import Forge

/// The follower's Progress tab over a synthetic tracker (public/hub/ProgressView.jsx).
@Suite("Parent progress")
struct ParentProgressTests {
    private func app(_ id: String, _ name: String, round: String = "", stage: String = "working", deadline: String = "", decision: String = "none", extra: String = "") -> String {
        #"{"id":"\#(id)","name":"\#(name)","status":"\#(stage == "working" ? "in_progress" : "complete")","stage":"\#(stage)","round":"\#(round)","deadline":"\#(deadline)","decision":{"state":"\#(decision)","portalText":""}\#(extra)}"#
    }

    private func progress(_ apps: [String]) throws -> ParentProgress {
        let json = #"{"flags":[],"apps":[\#(apps.joined(separator: ","))]}"#
        return ParentProgress(tracker: try JSONDecoder().decode(TrackerView.self, from: Data(json.utf8)), today: "2026-10-01")
    }

    @Test func tabsAreOnlyTheOnesWithSchools() throws {
        let p = try progress([
            app("1", "Alpha U", round: "EA", deadline: "2026-11-01"), app("2", "Beta U", round: "ED", deadline: "2026-11-01"),
            app("3", "UC Example", round: "RD"), app("4", "Gamma U", round: "ED2"), app("5", "Delta U"),
            app("6", "Epsilon U", round: "Rolling", stage: "waiting", decision: "hidden"),
        ])
        #expect(p.tabs.map(\.tab) == [.overview, .decisions, .early, .rolling, .rd, .uc, .other])
        #expect(p.tabs.map(\.count) == [6, 1, 2, 1, 1, 1, 1])
        #expect(p.tabs[2].label == "Nov 1")
        #expect(p.apps(in: .rd).map(\.id) == ["4"])
        #expect(try progress([]).tabs.map(\.tab) == [.overview])
    }

    @Test func earlyLabelNeedsMostSchoolsOnOneDate() throws {
        let split = try progress([app("1", "A", round: "EA", deadline: "2026-11-01"), app("2", "B", round: "EA", deadline: "2026-11-15")])
        #expect(split.tabs.first { $0.tab == .early }?.label == "Early")
        let undated = try progress([app("1", "A", round: "EA")])
        #expect(undated.tabs.first { $0.tab == .early }?.label == "Early")
    }

    @Test func groupsSortByStageThenDeadline() throws {
        let p = try progress([
            app("1", "Zed", round: "RD", stage: "waiting", deadline: "2026-12-01"),
            app("2", "Yew", round: "RD", deadline: "2027-01-05"), app("3", "Xenia", round: "RD", deadline: "2027-01-01"),
        ])
        #expect(p.apps(in: .rd).map(\.id) == ["3", "2", "1"])
        #expect(p.search("zed").map(\.id) == ["1"])
        #expect(p.search("nothing").isEmpty)
    }

    /// Shared views send only good checks, without `ok`; that must not read as a failed check.
    @Test func aSharedPortalCheckIsNotAFailure() throws {
        let shared = #","portal":{"checkedAt":1,"statusText":"Under review","update":"","checklist":[]}"#
        let p = try progress([app("1", "Alpha U", round: "RD", stage: "waiting", extra: shared)])
        #expect(p.summary.attention.isEmpty)
        #expect(p.summary.waiting.map(\.id) == ["1"])
        let failed = try progress([app("1", "Alpha U", round: "RD", stage: "waiting", extra: #","portal":{"checkedAt":1,"ok":false}"#)])
        #expect(failed.summary.attention.map(\.id) == ["1"])
    }
}
