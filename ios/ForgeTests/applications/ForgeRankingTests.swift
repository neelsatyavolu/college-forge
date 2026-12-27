import Foundation
import Testing
@testable import Forge

@Suite("Forge ranking")
@MainActor
struct ForgeRankingTests {
    private struct Tokens: AccessTokenProvider {
        func validAccessToken() async throws -> String? { "t" }
        func refreshedAccessToken(replacing token: String) async throws -> String { token }
        func invalidate() async {}
    }

    private func ranking() throws -> ForgeRankingResponse { try Fixture.decode(ForgeRankingResponse.self, "forge-ranking") }

    @Test func decodesRowsAndPicks() throws {
        let r = try ranking()
        #expect(r.count == 171)
        #expect(r.picks.schoolMajors == ["101": ["econ"]])
        #expect(r.majorList(r.picks.majors, none: "-") == "Economics, Computer science")
        #expect(r.majorList([], none: ForgeRankingFormat.anyMajor) == "No major in particular")
        let alder = try #require(r.row(101))
        #expect(alder.logo == "/logos/alder.png")
        #expect(alder.niche?.dorms == "B+")
        #expect(r.row(102)?.parts.campus == nil)
        #expect(r.row(999) == nil)
    }

    @Test func myschoolsKeepRankingOrderWithUnrankedLast() throws {
        let items = ListRankItem.items(try ranking())
        #expect(items.map(\.id) == ["a1", "a3", "a4"])
        #expect(items.map(\.rank) == [12, 168, nil])
        #expect(items[0].summary == "Forge #12 · U.S. News #15 · Forbes #9")
        #expect(items[0].published == "U.S. News #15 · Forbes #9")
        #expect(items.map(\.isOutside) == [false, true, false])
        #expect(items[2].summary == "Not ranked")
        let order = ListRankOrder.chanceOrder(items, stage: { $0 == "a1" ? .admitted : .working }, estimate: { $0 == "a4" ? 90 : nil })
        #expect(order.map(\.id) == ["a1", "a3", "a4"])
        #expect(order.map(\.score) == [12, nil, nil])
    }

    @Test func schoolsOutsideTheRankingSayAbout() throws {
        let r = try ranking()
        let cedar = try #require(r.row(103))
        #expect(ForgeRankingFormat.place(cedar.rank, listed: cedar.listed) == "about #168")
        #expect(ForgeRankingFormat.summary(cedar) == "Forge about #168")
        #expect(ForgeRankingFormat.place(12, listed: true) == "#12")
        #expect(ForgeRankingFormat.outside(count: r.count).hasPrefix("Outside the 171 ranked colleges"))
    }

    @Test func figuresAndEstimates() throws {
        let r = try ranking()
        let alder = try #require(r.row(101)), birch = try #require(r.row(102))
        #expect(ForgeRankingFormat.fourYearPay(alder) == "$91,200 est.")
        #expect(ForgeRankingFormat.fourYearPay(birch) == "$60,000")
        #expect(ForgeRankingFormat.percent(0.0432, digits: 1) == "4.3%")
        #expect(ForgeRankingFormat.percent(0.954) == "95%")
        #expect(ForgeRankingFormat.likely(alder) == "Likely between 9 and 15")
        #expect(ForgeRankingFormat.likely(birch) == nil)
        #expect(ForgeRankingFormat.name(alder.name) == "University of Alder–North Bend")
        #expect(ForgeRankingFormat.scoredOn(alder, in: r) == "Economics")
        #expect(ForgeRankingFormat.scoredOn(alder, in: r, short: true) == "Econ")
        #expect(ForgeRankingFormat.scoredOn(birch, in: r) == "Doesn’t offer your majors")
        #expect(ForgeRankingFormat.published(birch) == "U.S. News liberal arts #7")
    }

    @Test func searchesNamesAndPlaces() throws {
        let rows = try ranking().rows
        #expect(ForgeRankingFormat.filter(rows, query: "alder north").map(\.id) == [101])
        #expect(ForgeRankingFormat.filter(rows, query: " wa ").map(\.id) == [103])
        #expect(ForgeRankingFormat.filter(rows, query: "").count == 3)
    }

    @Test func majorsAtOneSchoolNeedMajorsPickedOverall() throws {
        let picked = try ranking()
        #expect(picked.canPickMajors(at: try #require(picked.row(101))))
        let text = String(decoding: try Fixture.data("forge-ranking"), as: UTF8.self)
        for (from, to) in [(#""majors": ["econ", "cs"]"#, #""majors": []"#), (#""workspace": true"#, #""workspace": false"#)] {
            #expect(text.contains(from))
            let r = try JSONDecoder().decode(ForgeRankingResponse.self, from: .json(text.replacingOccurrences(of: from, with: to)))
            #expect(!r.canPickMajors(at: try #require(r.row(101))))
        }
    }

    @Test func requestBodies() throws {
        let shared = try ForgeRankingRequest.save(majors: ["econ", "cs"])
        #expect(shared.method == "PUT")
        #expect(shared.path == "/api/rankings/me")
        #expect(shared.body == Data(#"{"targets":["econ","cs"]}"#.utf8))
        #expect(try ForgeRankingRequest.save(majors: []).body == Data(#"{"targets":[]}"#.utf8))
        #expect(try ForgeRankingRequest.save(majors: ["econ"], school: 101).body == Data(#"{"schoolMajors":{"101":["econ"]}}"#.utf8))
        #expect(try ForgeRankingRequest.save(majors: [], school: 101).body == Data(#"{"schoolMajors":{"101":[]}}"#.utf8))
        #expect(ForgeRankingRequest.list().query.isEmpty)
        #expect(ForgeRankingRequest.list(trying: ["econ", "cs"]).query == [URLQueryItem(name: "majors", value: "econ,cs")])
    }

    @Test func savingMajorsReloads() async throws {
        let body = try Fixture.data("forge-ranking")
        let transport = MockTransport { $0.httpMethod == "PUT" ? (200, .json(#"{"ok":true,"saved":true}"#)) : (200, body) }
        let api = APIClient(config: testConfig, transport: transport, tokens: Tokens())
        let model = ForgeRankingModel()
        await model.load(api: api)
        try await model.setMajors(["cs"], api: api)
        #expect(transport.requests.map(\.httpMethod) == ["GET", "PUT", "GET"])
        #expect(transport.requests.last?.url?.query() == nil)
    }

    @Test func withoutAWorkspaceMajorsAreOnlyTried() async throws {
        let text = String(decoding: try Fixture.data("forge-ranking"), as: UTF8.self).replacingOccurrences(of: #""workspace": true"#, with: #""workspace": false"#)
        let transport = MockTransport { _ in (200, .json(text)) }
        let api = APIClient(config: testConfig, transport: transport, tokens: Tokens())
        let model = ForgeRankingModel()
        await model.load(api: api)
        try await model.setMajors(["cs"], api: api)
        #expect(transport.requests.map(\.httpMethod) == ["GET", "GET"])
        #expect(transport.requests.last?.url?.query() == "majors=cs")
    }

    @Test func aRefusedSaveThrows() async throws {
        let transport = MockTransport { _ in (200, .json(#"{"ok":true,"saved":false}"#)) }
        let api = APIClient(config: testConfig, transport: transport, tokens: Tokens())
        await #expect(throws: APIError.self) { try await ForgeRankingModel().setMajors(["cs"], api: api) }
    }
}
