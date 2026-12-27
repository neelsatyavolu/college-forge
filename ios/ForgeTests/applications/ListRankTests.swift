import Foundation
import Testing
@testable import Forge

@Suite("Ranked list: Rank + chances order")
struct ListRankTests {
    private func row(_ id: String, _ rank: Int?) -> ListRankItem {
        ListRankItem(id: id, name: "School \(id)", rank: rank)
    }

    @Test func chanceOrderDividesRankByChance() {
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
        let items = [("Gamma", "RD"), ("University of California, Alder", "RD"), ("UC Birch", ""), ("Alpha", "ED"), ("Beta", "REA"), ("Delta", "")]
            .map { ListRankItem(id: $0.0, name: $0.0, round: $0.1) }
        #expect(ListRankOrder.copyText(items) == "Gamma - RD\nUniversity of California, Alder - UC\nUC Birch - UC\nAlpha - ED1\nBeta - EA\nDelta")
    }
}
