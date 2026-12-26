import Foundation
import Testing
@testable import Forge

@Suite("Essay AI check")
@MainActor
struct EssayAiCheckTests {
    private func store(_ transport: MockTransport) -> WorkspaceStore {
        let manager = TokenManager(store: MemoryTokenStore(), devToken: "t") { _ in throw APIError.signedOut }
        return WorkspaceStore(api: APIClient(config: testConfig, transport: transport, tokens: manager))
    }

    @Test func savedChecksDecodeAndOldOnesAreGPTZero() throws {
        let json = #"{"revision":1,"essayAiChecks":{"a":{"checkedAt":5,"verdict":"human","ai":0.1,"mixed":0,"human":0.9,"words":300},"b":{"checkedAt":5,"source":"pangram","verdict":"ai","ai":1,"mixed":0,"human":0,"words":80},"c":7}}"#
        let checks = try JSONDecoder().decode(Workspace.self, from: Data(json.utf8)).essayAiChecks
        #expect(checks["a"]?.source == .gptzero)
        #expect(checks["a"]?.verdict == .human)
        #expect(checks["b"]?.source == .pangram)
        #expect(checks["c"] == nil || checks["c"]?.verdict == nil)
    }

    @Test func aScanSavesTheTotalsAndReturnsTheFlags() async throws {
        let transport = MockTransport { _ in
            (200, Data(#"{"success":true,"data":{"revision":9,"essayAiChecks":{"e1":{"checkedAt":5,"source":"pangram","verdict":"mixed","ai":0.2,"mixed":0.3,"human":0.5,"words":60}}},"result":{"verdict":"mixed","ai":0.2,"mixed":0.3,"human":0.5,"message":"","flagged":[{"sentence":"One.","prob":0.9}],"flaggedCount":4}}"#.utf8))
        }
        let store = store(transport)
        let result = try await store.scanEssay(id: "e1", with: .pangram)
        #expect(result.flagged == ["One."])
        #expect(result.flaggedCount == 4)
        #expect(store.workspace.essayAiChecks["e1"]?.verdict == .mixed)
        #expect(transport.requests.first?.url?.path == "/api/pangram/scan")
        #expect(try #require(transport.requests.first).timeoutInterval > 150, "Pangram can take that long")
    }

    @Test func aRefusalKeepsTheServersWords() async {
        let store = store(MockTransport { _ in (409, Data(#"{"success":false,"error":"Reconnect GPTZero."}"#.utf8)) })
        await #expect(throws: APIError.server(status: 409, message: "Reconnect GPTZero.")) { try await store.scanEssay(id: "e1", with: .gptzero) }
    }

    @Test func labels() {
        #expect(EssayAiCheckRules.percent(0.125) == "13%")
        #expect(EssayAiCheckRules.flaggedLabel(1, .gptzero) == "1 flagged sentence")
        #expect(EssayAiCheckRules.flaggedLabel(3, .pangram) == "3 flagged passages")
    }

    @Test func appearanceChoices() {
        #expect(AppearanceChoice.system.colorScheme == nil)
        #expect(AppearanceChoice.dark.colorScheme == .dark)
        #expect(AppearanceChoice.allCases.map(\.label) == ["Automatic", "Light", "Dark"])
    }
}
