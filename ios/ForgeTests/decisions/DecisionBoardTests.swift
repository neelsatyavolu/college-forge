import Foundation
import Testing
@testable import Forge

@Suite("Decision board priorities")
@MainActor
struct DecisionBoardTests {
    private struct Tokens: AccessTokenProvider {
        func validAccessToken() async throws -> String? { "t" }
        func refreshedAccessToken(replacing token: String) async throws -> String { token }
        func invalidate() async {}
    }

    private nonisolated static let defaults: DecisionWeights = ["career": 60, "cost": 20, "switching": 10, "campus": 5, "reputation": 5]

    private nonisolated static func school(fit: String?) -> String {
        """
        {"id":"a1","name":"Alder College","logo":null,"standing":"admitted","pickable":true,"position":12,"average":12,
         "rankSummary":"Forge #12 · U.S. News #15 · Forbes #9","careerCovered":true,"pros":[],"cons":[],"switch":[],"cost":null,"costNote":"No cost data yet.",
         "aidOffer":null,"awards":[],"notes":"","decisionNote":""\(fit.map { ",\"fit\":\($0)" } ?? "")}
        """
    }

    private nonisolated static func board(career: Int = 60) -> Data {
        let fit = #"{"score":71.4,"parts":{"career":93,"cost":null,"switching":100,"campus":40,"reputation":88},"missing":["cost"]}"#
        return .json("""
        {"schools":[\(school(fit: fit))],"picks":null,"stale":false,"fingerprint":"f","targets":["Economics"],
         "weights":{"career":\(career),"cost":20,"switching":10,"campus":5,"reputation":5},
         "defaults":{"career":60,"cost":20,"switching":10,"campus":5,"reputation":5},
         "priorities":[{"key":"career","label":"Career","about":"Jobs and pay"},{"key":"cost","label":"Cost","about":"A year after grants"}]}
        """)
    }

    @Test func decodesFitAndPriorities() throws {
        let board = try JSONDecoder().decode(DecisionBoardResponse.self, from: Self.board())
        let school = try #require(board.schools.first)
        #expect(school.fit?.score == 71.4)
        #expect(school.fit?.part("career") == 93)
        #expect(school.fit?.part("cost") == nil)
        #expect(school.fit?.missing == ["cost"])
        #expect(school.rankText == "#12")
        #expect(board.weights == Self.defaults)
        #expect(board.priorities?.map(\.key) == ["career", "cost"])
    }

    @Test func anOlderServerStillDecodes() throws {
        for fit in [nil, "null"] {
            let json = #"{"schools":[\#(Self.school(fit: fit))],"picks":null,"stale":false,"fingerprint":"f","targets":[]}"#
            let board = try JSONDecoder().decode(DecisionBoardResponse.self, from: .json(json))
            #expect(board.weights == nil && board.defaults == nil && board.priorities == nil)
            #expect(board.schools.first?.fit == nil)
        }
    }

    @Test func aSchoolOutsideTheRankingSaysAbout() throws {
        let json = Self.school(fit: nil).replacingOccurrences(of: "Forge #12", with: "Forge about #12")
        #expect(try JSONDecoder().decode(DecisionBoardResponse.School.self, from: .json(json)).rankText == "about #12")
    }

    @Test func sharesAreOfTheTotal() {
        #expect(Self.defaults.share("career") == 60)
        let scaled: DecisionWeights = ["career": 12, "cost": 4, "switching": 2, "campus": 1, "reputation": 1]
        #expect(scaled.share("career") == 60 && scaled.share("campus") == 5)
        #expect(Self.defaults.setting("career", to: 100)?.share("career") == 71)
        let one: DecisionWeights = ["career": 5, "cost": 0]
        #expect(one.setting("career", to: 0) == nil)
        #expect(one.setting("cost", to: 5)?.share("career") == 50)
    }

    @Test func quickChangesSendOnlyTheNewestWeights() async throws {
        let transport = MockTransport { request in
            let sent = (request.jsonBody?["weights"] as? [String: Int])?["career"]
            return (200, Self.board(career: sent ?? 60))
        }
        let api = APIClient(config: testConfig, transport: transport, tokens: Tokens())
        let model = DecisionBoardModel(delay: .milliseconds(20))
        await model.load(api: api)
        model.change(try #require(Self.defaults.setting("career", to: 80)), api: api)
        let newest = try #require(Self.defaults.setting("career", to: 30))
        model.change(newest, api: api)
        #expect(model.weights == newest)
        await model.settle()
        let puts = transport.requests.filter { $0.httpMethod == "PUT" }
        #expect(puts.count == 1)
        #expect(puts.first?.url?.path == "/api/decisions/board")
        #expect(puts.first?.jsonBody?.keys.sorted() == ["weights"])
        #expect(puts.first?.jsonBody?["weights"] as? [String: Int] == newest)
        #expect(model.board?.weights == newest)
        #expect(!model.saveFailed)
    }

    @Test func aChangeDuringASaveWins() async throws {
        let gate = Counter()
        let transport = MockTransport { request in
            if request.httpMethod == "PUT", await gate.increment() == 1 { try await Task.sleep(for: .milliseconds(150)) }
            let sent = (request.jsonBody?["weights"] as? [String: Int])?["career"]
            return (200, Self.board(career: sent ?? 60))
        }
        let api = APIClient(config: testConfig, transport: transport, tokens: Tokens())
        let model = DecisionBoardModel(delay: .milliseconds(5))
        await model.load(api: api)
        model.change(try #require(Self.defaults.setting("career", to: 80)), api: api)
        while await gate.value == 0 { try await Task.sleep(for: .milliseconds(2)) }
        model.change(try #require(Self.defaults.setting("career", to: 30)), api: api)
        await model.settle()
        #expect(await gate.value == 2)
        #expect(model.board?.weights?["career"] == 30)
    }

    @Test func aFailedSaveKeepsTheChangeAndSaysSo() async throws {
        let transport = MockTransport { $0.httpMethod == "PUT" ? (500, .json(#"{"error":"no"}"#)) : (200, Self.board()) }
        let api = APIClient(config: testConfig, transport: transport, tokens: Tokens())
        let model = DecisionBoardModel(delay: .milliseconds(1))
        await model.load(api: api)
        model.change(try #require(Self.defaults.setting("career", to: 30)), api: api)
        await model.settle()
        #expect(model.saveFailed)
        #expect(model.weights?["career"] == 30)
        #expect(model.board?.weights?["career"] == 60)
    }
}
