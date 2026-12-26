import Foundation
import Testing
@testable import Forge

@Suite("Ranked list: Rank + chances order")
struct ListRankTests {
    private func row(_ id: String, _ average: Double?) -> RankListResponse.Row {
        RankListResponse.Row(id: id, name: "School \(id)", position: nil, average: average, summary: "", detail: "", outcome: nil)
    }

    @Test func chanceOrderDividesAverageByChance() {
        // Rank order: a (#10), b (#15), c (#20). At 50%, 100%, 100%: a scores 20, b 15, c 20.
        let rows = [row("a", 10), row("b", 15), row("c", 20)]
        let chances = ["a": 50, "b": 100, "c": 100]
        let out = ListRankOrder.chanceOrder(rows, stage: { _ in .working }, estimate: { chances[$0] })
        #expect(out.map(\.id) == ["b", "a", "c"]) // a and c tie at 20: rank order breaks it
        #expect(out.map(\.group) == [0, 0, 0])
        #expect(out[1].score == 20)
    }

    @Test func groupsFollowTheWebsOrder() {
        // Unranked last, denied/closed after ranked-without-estimate, admitted counts as 100%.
        let rows = [row("unranked", nil), row("denied", 3), row("noEstimate", 5), row("admitted", 40), row("scored", 8)]
        let stages: [String: AppStage] = ["denied": .denied, "admitted": .admitted]
        let chances = ["denied": 90, "scored": 10, "unranked": 50]
        let out = ListRankOrder.chanceOrder(rows, stage: { stages[$0] ?? .working }, estimate: { chances[$0] })
        #expect(out.map(\.id) == ["admitted", "scored", "noEstimate", "denied", "unranked"])
        #expect(out.map(\.group) == [0, 0, 1, 2, 3])
        #expect(out[0].chance == 100)
        #expect(out[3].chance == nil) // a denied school's estimate doesn't count
        #expect(out[4].chance == 50)
    }

    @Test func weightsShowSharesAndNeverAllReachZero() throws {
        let w = ListWeights(usn: 100, forbes: 50, career: 50)
        #expect(w.percent(\.usn) == 50)
        #expect(w.percent(\.career) == 25)
        #expect(ListWeights.equal.isEqual && !w.isEqual)
        #expect(ListWeights(usn: 5, forbes: 0, career: 0).setting(\.usn, to: 0) == nil)
        #expect(w.setting(\.usn, to: 0) == ListWeights(usn: 0, forbes: 50, career: 50))
        // An older server's answer has no weights.
        let old = try JSONDecoder().decode(RankListResponse.self, from: Data(#"{"rows":[],"copyText":""}"#.utf8))
        #expect(old.weights == nil)
    }

    @Test func zeroOrOverHundredEstimates() {
        let out = ListRankOrder.chanceOrder([row("a", 10), row("b", 12)], stage: { _ in .working }, estimate: { $0 == "a" ? 0 : 140 })
        #expect(out.map(\.id) == ["b", "a"])
        #expect(out[0].chance == 100)
        #expect(out[1].chance == nil)
    }

    @Test func noEstimatesIgnoresAdmitted() {
        let rows = [row("a", 10), row("b", 12)]
        let stage: (String) -> AppStage? = { $0 == "a" ? .admitted : .working }
        let none = ListRankOrder.chanceOrder(rows, stage: stage, estimate: { _ in nil })
        #expect(ListRankOrder.noEstimates(none, stage: stage))
        let some = ListRankOrder.chanceOrder(rows, stage: stage, estimate: { _ in 30 })
        #expect(!ListRankOrder.noEstimates(some, stage: stage))
        #expect(!ListRankOrder.noEstimates([], stage: stage))
    }

    @Test func copyTextFollowsTheShownOrder() {
        let rows = [row("a", 1), row("b", 2), row("c", 3)]
        let text = "Alpha - ED1\nBeta - RD\nGamma - UC"
        #expect(ListRankOrder.copyText(text, rows: rows, order: ["c", "a", "b"]) == "Gamma - UC\nAlpha - ED1\nBeta - RD")
        #expect(ListRankOrder.copyText("Only one", rows: rows, order: ["c"]) == "Only one")
    }

    @Test func kickstartFiguresReadLikeTheWebsite() throws {
        #expect(Kickstart.versusMajor(1.25) == "+25%")
        #expect(Kickstart.versusMajor(0.9) == "−10%")
        #expect(Kickstart.percent(0.927) == "93%")
        #expect(Kickstart.percent(nil) == "—")
        #expect(Kickstart.round(-10.5) == -10)
        #expect(Kickstart.round(2.5) == 3)
        #expect(Kickstart.percentile(0) == 50)
        #expect(Kickstart.range([2, 8]) == "2–8")
        #expect(Kickstart.range([3, 3]) == nil)
        let coop = KickstartFigure(value: 0.5, z: nil, url: nil, quote: nil, classYear: nil, windowMonths: nil, knowledgeRate: nil, estimated: nil, partial: nil)
        #expect(Kickstart.show("coop", coop) == "Some students")
        #expect(Kickstart.show("outcome", nil) == "—")
        let est = KickstartFigure(value: 0.9, z: 0, url: nil, quote: nil, classYear: nil, windowMonths: nil, knowledgeRate: nil, estimated: true, partial: nil)
        #expect(Kickstart.show("outcome", est) == "Est.")
    }

    @Test func kickstartDecodesAndSearches() throws {
        let json = """
        {"generated":"2026-12-11","weights":{"quality":50,"outcome":25,"launch":25},"used":["quality","outcome","launch"],
         "shown":["coop","funding"],"reporters":1,"unranked":[],
         "colleges":[{"key":"sample-tech","name":"Sample Institute of Technology","state":"MA","list":"usn","listRank":3,
           "score":99.6,"rank":1,"range":[1,4],"estimated":["outcome"],"partial":[],
           "measures":{"quality":{"value":1.5,"z":2}},
           "schools":[{"name":"School of Engineering","match":["engineering"],"score":98,"rank":2,"range":[2,2],"measures":{}}]},
          {"key":"test-college","name":"The Test College & Seminary","state":null,"list":"lac","listRank":7,
           "score":40,"rank":2,"range":[2,2],"estimated":[],"partial":["outcome"],"measures":{},"schools":[]}]}
        """
        let data = try JSONDecoder().decode(KickstartData.self, from: Data(json.utf8))
        #expect(data.colleges.count == 2)
        let first = data.colleges[0], second = data.colleges[1]
        #expect(Kickstart.place(first) == "MA · National #3")
        #expect(Kickstart.place(second) == "Liberal arts #7")
        #expect(Kickstart.notes(first) == ["outcome rate estimated", "1 school ranked inside"])
        #expect(Kickstart.notes(second) == ["outcome rate partial"])
        #expect(Kickstart.filter(data.colleges, query: "test college and").map(\.key) == ["test-college"])
        #expect(Kickstart.filter(data.colleges, query: "  ").count == 2)
    }

    @Test func kickstartTabSitsAfterAllMajors() {
        let tabs = [RankingsTab(id: "path", label: "My path"), RankingsTab(id: "overall", label: "All majors"), RankingsTab(id: "cs", label: "CS")]
        #expect(RankingsView.tabs(tabs).map(\.id) == ["path", "overall", "kickstart", "cs"])
        #expect(RankingsView.tabs([RankingsTab(id: "path", label: "My path")]).map(\.id) == ["path", "kickstart"])
    }
}
