import Foundation

/// How the Forge ranking's figures read, the same as on the website (lib/forge-list.ts summaryOf).
enum ForgeRankingFormat {
    static let method = "66% career outcomes, 15% campus life, 19% U.S. News and Forbes. Each college is scored on its best major among the ones you pick."
    static let methodologyPath = "/rankings/methodology"
    static let estimated = "Estimated: the government withholds this figure because too few graduates are behind it."
    static let anyMajor = "No major in particular"
    static let payYears = [1, 4, 5, 7]
    static let shareYears = [1, 5]

    /// "#12", or "about #180" for a school outside the ranking.
    static func place(_ rank: Int, listed: Bool) -> String {
        listed ? "#\(rank)" : "about #\(rank)"
    }

    static func outside(count: Int) -> String {
        "Outside the \(count) ranked colleges. This is about where it would land."
    }

    /// "University of Alder--North Bend" is how catalog names mark a campus.
    static func name(_ raw: String) -> String { raw.replacingOccurrences(of: "--", with: "–") }

    static func money(_ dollars: Int) -> String { "$" + dollars.formatted(.number.locale(Locale(identifier: "en_US"))) }

    static func percent(_ share: Double, digits: Int = 0) -> String {
        (share * 100).formatted(.number.precision(.fractionLength(digits)).locale(Locale(identifier: "en_US"))) + "%"
    }

    static func estimate(_ text: String, _ estimated: Bool) -> String { estimated ? "\(text) est." : text }

    /// "Likely between 9 and 15"; nil when the range is one place.
    static func likely(_ row: ForgeRankingRow) -> String? {
        guard let low = row.range.first, let high = row.range.last, low != high else { return nil }
        return "Likely between \(low) and \(high)"
    }

    /// Median pay 4 years out, marked when it is an estimate.
    static func fourYearPay(_ row: ForgeRankingRow) -> String? {
        guard let index = payYears.firstIndex(of: 4), row.pay.indices.contains(index) else { return nil }
        return estimate(money(row.pay[index]), row.est.contains(index))
    }

    /// "U.S. News #15 · Forbes #9"; empty when neither ranks it.
    static func published(_ row: ForgeRankingRow) -> String {
        let usn = row.usn.map { "U.S. News #\($0)" } ?? row.lac.map { "U.S. News liberal arts #\($0)" }
        return [usn, row.forbes.map { "Forbes #\($0)" }].compactMap { $0 }.joined(separator: " · ")
    }

    /// "Forge #12 · U.S. News #15 · Forbes #9".
    static func summary(_ row: ForgeRankingRow) -> String {
        ["Forge \(place(row.rank, listed: row.listed))", published(row)].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    /// What the school's score is based on.
    static func scoredOn(_ row: ForgeRankingRow, in response: ForgeRankingResponse, short: Bool = false) -> String {
        if row.offersNone { return "Doesn’t offer your majors" }
        guard let key = row.major else { return "All its majors" }
        return (short ? response.majors.first { $0.key == key }?.short : nil) ?? response.majorLabel(key)
    }

    static func filter(_ rows: [ForgeRankingRow], query: String) -> [ForgeRankingRow] {
        let q = OfficialRankingMatch.nameKey(query)
        guard !q.isEmpty else { return rows }
        return rows.filter { OfficialRankingMatch.nameKey("\($0.name) \($0.city) \($0.state)").contains(q) }
    }
}
