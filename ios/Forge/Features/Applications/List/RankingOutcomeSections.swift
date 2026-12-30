import SwiftUI

/// Pay and jobs after graduating, with estimated figures marked.
struct RankingOutcomeSections: View {
    let row: ForgeRankingRow

    var body: some View {
        Section {
            ForEach(Array(zip(ForgeRankingFormat.payYears, row.pay).enumerated()), id: \.offset) { index, item in
                RankingFact(Self.years(item.0), ForgeRankingFormat.estimate(ForgeRankingFormat.money(item.1), row.est.contains(index)))
            }
            RankingFact("Top quarter, 7 years", ForgeRankingFormat.money(row.top))
        } header: {
            SectionTitle("Median pay after graduating")
        } footer: { SectionNote {
            Text("Top-quarter pay is Forge’s own estimate.")
        } }
        Section {
            shares("Working", row.work)
            shares("Out-earning high school graduates", row.above)
            RankingFact("Reached the top 1%", row.top1.map { ForgeRankingFormat.percent($0, digits: 1) } ?? "No data")
        } header: {
            SectionTitle("Jobs and earnings")
        } footer: { SectionNote {
            if row.workEst || !row.est.isEmpty { Text("est. = " + ForgeRankingFormat.estimated) }
        } }
    }

    private func shares(_ label: String, _ values: [Double]) -> some View {
        ForEach(Array(zip(ForgeRankingFormat.shareYears, values)), id: \.0) { year, value in
            RankingFact("\(label), \(Self.years(year))", ForgeRankingFormat.estimate(ForgeRankingFormat.percent(value), row.workEst))
        }
    }

    private static func years(_ n: Int) -> String { n == 1 ? "1 year" : "\(n) years" }
}
