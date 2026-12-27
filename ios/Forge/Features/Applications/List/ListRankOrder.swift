import Foundation

/// The List tab's two orders (public/hub/RankList.jsx RANK_MODES).
enum ListRankMode: String, CaseIterable, Identifiable {
    case rank, chances
    var id: String { rawValue }

    var title: String {
        switch self {
        case .rank: "By rank"
        case .chances: "Rank + chances"
        }
    }
}

/// One of the student's applications with its place in the Forge ranking.
struct ListRankItem: Identifiable, Hashable {
    /// The application's id.
    let id: String
    let name: String
    var round = ""
    var outcome: String?
    /// The ranking row; nil when Forge has no data for the school.
    var school: Int?
    var rank: Int?
    /// Outside the ranked colleges: `rank` is about where it would land.
    var isOutside = false
    /// "Forge #12 · U.S. News #15 · Forbes #9".
    var summary = "Not ranked"
    /// The same without the Forge rank.
    var published = ""
    var logo: String?

    /// The student's applications in ranking order, unranked last.
    static func items(_ response: ForgeRankingResponse) -> [ListRankItem] {
        let rows = Dictionary(response.rows.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        let items = response.mine.map { mine -> ListRankItem in
            guard let row = mine.school.flatMap({ rows[$0] }) else {
                return ListRankItem(id: mine.appId, name: mine.name, round: mine.round, outcome: mine.outcome)
            }
            return ListRankItem(
                id: mine.appId, name: mine.name, round: mine.round, outcome: mine.outcome, school: row.id, rank: row.rank,
                isOutside: !row.listed, summary: ForgeRankingFormat.summary(row),
                published: ForgeRankingFormat.published(row), logo: row.logo
            )
        }
        return items.filter { $0.rank != nil } + items.filter { $0.rank == nil }
    }
}

/// One row in "Rank + chances" order.
struct ListChanceRow: Identifiable, Hashable {
    let item: ListRankItem
    /// The estimated chance, 1 to 100 (admitted counts as 100); nil without an estimate.
    let chance: Int?
    /// Forge rank ÷ chance; lower is better. nil when either is missing.
    let score: Double?
    /// 0 scored, 1 ranked with no estimate, 2 denied or closed, 3 unranked.
    let group: Int
    var id: String { item.id }
}

/// Ports `chanceOrder` and `copyText` from public/hub/rank-list.js.
enum ListRankOrder {
    /// The rank order re-sorted by Forge rank ÷ chance: a #10 school at 50% sits level with a #20 at 100%.
    /// Ranked schools without an estimate follow, then denied or closed ones, then unranked; ties keep rank order.
    static func chanceOrder(
        _ items: [ListRankItem],
        stage: (String) -> AppStage?,
        estimate: (String) -> Int?
    ) -> [ListChanceRow] {
        let scored = items.enumerated().map { index, item -> (ListChanceRow, Int) in
            let s = stage(item.id)
            let closed = s == .denied || s == .closed
            let est: Int? = s == .admitted ? 100 : closed ? nil : estimate(item.id)
            let chance = est.flatMap { $0 > 0 ? min(100, $0) : nil }
            let score: Double? = if let rank = item.rank, let chance { Double(rank) / (Double(chance) / 100) } else { nil }
            let group = item.rank == nil ? 3 : score != nil ? 0 : closed ? 2 : 1
            return (ListChanceRow(item: item, chance: chance, score: score, group: group), index)
        }
        return scored.sorted { a, b in
            if a.0.group != b.0.group { return a.0.group < b.0.group }
            if a.0.group == 0, let x = a.0.score, let y = b.0.score, x != y { return x < y }
            return a.1 < b.1
        }.map(\.0)
    }

    /// True when "Rank + chances" has nothing to sort on: no school short of admitted has an estimate.
    static func noEstimates(_ rows: [ListChanceRow], stage: (String) -> AppStage?) -> Bool {
        !rows.isEmpty && !rows.contains { $0.chance != nil && stage($0.id) != .admitted }
    }

    /// "Cornell University - ED1", one line per school in the order shown; UC campuses say "UC".
    static func copyText(_ items: [ListRankItem]) -> String {
        // Restrictive early action is still early action for this list.
        let rounds = ["ED": "ED1", "ED2": "ED2", "EA": "EA", "REA": "EA", "RD": "RD", "Rolling": "Rolling"]
        return items.map { item in
            let name = item.name.lowercased()
            let isUC = name.hasPrefix("university of california") || name.hasPrefix("uc ")
            guard let round = isUC ? "UC" : rounds[item.round] else { return item.name }
            return "\(item.name) - \(round)"
        }.joined(separator: "\n")
    }
}
