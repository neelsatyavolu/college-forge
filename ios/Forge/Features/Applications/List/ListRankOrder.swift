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

/// One row in "Rank + chances" order.
struct ListChanceRow: Identifiable, Hashable {
    let row: RankListResponse.Row
    /// The estimated chance, 1 to 100 (admitted counts as 100); nil without an estimate.
    let chance: Int?
    /// Average rank ÷ chance; lower is better. nil when either is missing.
    let score: Double?
    /// 0 scored, 1 ranked with no estimate, 2 denied or closed, 3 unranked.
    let group: Int
    var id: String { row.id }
}

/// Ports `chanceOrder` and the List's copy text from public/hub/rank-list.js.
enum ListRankOrder {
    /// The rank order re-sorted by average rank ÷ chance: a #10 school at 50% sits level with a #20 at 100%.
    /// Ranked schools without an estimate follow, then denied or closed ones, then unranked; ties keep rank order.
    static func chanceOrder(
        _ rows: [RankListResponse.Row],
        stage: (String) -> AppStage?,
        estimate: (String) -> Int?
    ) -> [ListChanceRow] {
        let scored = rows.enumerated().map { index, row -> (ListChanceRow, Int) in
            let s = stage(row.id)
            let closed = s == .denied || s == .closed
            let est: Int? = s == .admitted ? 100 : closed ? nil : estimate(row.id)
            let chance = est.flatMap { $0 > 0 ? min(100, $0) : nil }
            let score: Double? = if let avg = row.average, let chance { avg / (Double(chance) / 100) } else { nil }
            let group = row.average == nil ? 3 : score != nil ? 0 : closed ? 2 : 1
            return (ListChanceRow(row: row, chance: chance, score: score, group: group), index)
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

    /// The server's copy text (one line per row, in rank order) re-ordered to `ids`.
    static func copyText(_ text: String, rows: [RankListResponse.Row], order ids: [String]) -> String {
        let lines = text.components(separatedBy: "\n")
        guard lines.count == rows.count else { return text }
        let byID = Dictionary(zip(rows.map(\.id), lines), uniquingKeysWith: { first, _ in first })
        return ids.compactMap { byID[$0] }.joined(separator: "\n")
    }
}
