import Foundation
import Testing
@testable import Forge

@Suite("Pay ranking")
struct PayRankingTests {
    private func decode(major: String, graduates: String, extra: String = "") throws -> PayRankingResponse {
        try JSONDecoder().decode(PayRankingResponse.self, from: .json("""
        {"major":\(major),"note":"Median pay 4 years after graduating.","release":"2026-10","majors":[{"key":"cs","label":"Computer science"}],
         "rows":[{"rank":1,"id":101,"name":"University of Alder--North Bend","logo":"/logos/alder.png","city":"North Bend","state":"OR","pay":123456,"graduates":\(graduates)\(extra)},
                 {"rank":2,"id":102,"name":"Birch College","logo":null,"city":"Birch","state":"ME","pay":98000,"graduates":\(graduates)}]}
        """))
    }

    @Test func decodesOverall() throws {
        let r = try decode(major: "null", graduates: "null")
        #expect(r.major == nil)
        #expect(r.majors.map(\.label) == ["Computer science"])
        #expect(r.rows[0].detail == "OR")
        #expect(r.rows[0].logo == "/logos/alder.png")
        #expect(ForgeRankingFormat.money(r.rows[0].pay) == "$123,456")
    }

    @Test func aMajorShowsItsGraduates() throws {
        #expect(try decode(major: "\"cs\"", graduates: "240").rows[0].detail == "OR · 240 graduates measured")
        #expect(try decode(major: "\"cs\"", graduates: "1").rows[0].detail == "OR · 1 graduate measured")
    }

    @Test func aPartlyWithheldMajorSaysSo() throws {
        let rows = try decode(major: "\"cs\"", graduates: "240", extra: #","partial":true"#).rows
        #expect(rows.map(\.detail) == ["OR · 240 graduates measured, some withheld", "ME · 240 graduates measured"])
    }

    @Test func searchesNameAndCity() throws {
        let rows = try decode(major: "null", graduates: "null").rows
        #expect(PayRanking.filter(rows, query: "alder north").map(\.id) == [101])
        #expect(PayRanking.filter(rows, query: "").count == 2)
    }

    @Test func requests() {
        #expect(PayRanking.request(major: nil).query.isEmpty)
        #expect(PayRanking.request(major: "cs").query == [URLQueryItem(name: "major", value: "cs")])
    }

    @Test func officialListsStartWithForgeAndEndWithPay() {
        #expect(OfficialRankingList.forge.title == "Forge ranking, all majors")
        #expect(OfficialRankingList.allCases.first == .forge)
        #expect(OfficialRankingList.allCases.last == .pay)
    }
}
