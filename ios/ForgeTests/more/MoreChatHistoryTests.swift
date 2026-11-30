import Foundation
import Testing
@testable import Forge

/// Saved Copilot conversations (app/api/workspace/copilot-chats). Synthetic data only.
@Suite("More: copilot chat history")
struct MoreChatHistoryTests {
    private func api(_ handler: @escaping MockTransport.Handler) -> (APIClient, MockTransport) {
        let tokens = TokenSet(accessToken: "t1", refreshToken: "r1", expiresAt: .now.addingTimeInterval(3600))
        let manager = TokenManager(store: MemoryTokenStore(tokens)) { _ in throw APIError.unavailable }
        let transport = MockTransport(handler)
        return (APIClient(config: testConfig, transport: transport, tokens: manager), transport)
    }

    @Test func newIDsMatchTheServerPattern() {
        for _ in 0..<20 { #expect(MoreChatHistory.isValidID(MoreChatHistory.newID())) }
        #expect(!MoreChatHistory.isValidID("short"))
        #expect(!MoreChatHistory.isValidID("has space in it"))
        #expect(!MoreChatHistory.isValidID(String(repeating: "a", count: 65)))
        #expect(MoreChatHistory.isValidID("abc_DEF-123"))
    }

    @Test func savableDropsEmptyTurns() {
        let turns = MoreChatHistory.savable([
            MoreChatMessage(role: .user, content: "Which deadline is first?"),
            MoreChatMessage(role: .assistant, content: "  "),
            MoreChatMessage(role: .assistant, content: "Test U, on Nov 1."),
        ])
        #expect(turns.map(\.role) == ["user", "assistant"])
        #expect(turns.last?.content == "Test U, on Nov 1.")
    }

    @Test func whenReadsLikeTheWeb() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try #require(TimeZone(identifier: "UTC"))
        let now = try #require(ISO8601DateFormatter().date(from: "2026-11-30T18:00:00Z"))
        #expect(MoreChatHistory.when("2026-11-30T09:05:00.000Z", now: now, calendar: calendar) == "9:05 AM")
        #expect(MoreChatHistory.when("2026-11-29T23:00:00Z", now: now, calendar: calendar) == "Yesterday")
        #expect(MoreChatHistory.when("2026-10-02T12:00:00Z", now: now, calendar: calendar) == "Oct 2")
        #expect(MoreChatHistory.when("2025-10-02T12:00:00Z", now: now, calendar: calendar) == "Oct 2, 2025")
        #expect(MoreChatHistory.when("not a date", now: now, calendar: calendar) == "")
    }

    @Test func metaCountsMessagesAndMarksTheOpenChat() {
        let chat = MoreChatSummary(id: "chat-0001", title: "Deadlines", updatedAt: "", count: 1)
        #expect(MoreChatHistory.meta(chat, isCurrent: false) == "1 message")
        #expect(MoreChatHistory.meta(MoreChatSummary(id: "chat-0001", title: "x", updatedAt: "", count: 4), isCurrent: true) == "4 messages · open now")
    }

    @Test func savedChatSkipsUnknownRoles() throws {
        let json = #"{"id":"chat-0001","title":"Deadlines","messages":[{"role":"user","content":"Hi"},{"role":"system","content":"x"},{"role":"assistant","content":""},{"role":"assistant","content":"Hello"}]}"#
        let chat = try JSONDecoder().decode(MoreSavedChat.self, from: Data(json.utf8))
        #expect(chat.chatMessages.map(\.role) == [.user, .assistant])
        #expect(chat.chatMessages.map(\.content) == ["Hi", "Hello"])
    }

    @Test func listsOpensSavesAndDeletes() async throws {
        let (client, transport) = api { request in
            switch (request.httpMethod ?? "GET", request.url?.query) {
            case ("GET", nil):
                return (200, .json(#"{"success":true,"data":[{"id":"chat-0001","title":"Deadlines","updatedAt":"2026-11-30T09:05:00Z","count":2}]}"#))
            case ("GET", _):
                return (200, .json(#"{"success":true,"data":{"id":"chat-0001","title":"Deadlines","messages":[{"role":"user","content":"Hi"}]}}"#))
            case ("POST", _):
                return (200, .json(#"{"success":true,"data":{"id":"chat-0001","title":"Deadlines","updatedAt":"x","count":2}}"#))
            default:
                return (200, .json(#"{"success":true,"data":[]}"#))
            }
        }
        let list = try await client.copilotChats()
        #expect(list.first?.title == "Deadlines" && list.first?.count == 2)
        let chat = try await client.copilotChat(id: "chat-0001")
        #expect(chat.chatMessages.count == 1)
        try await client.saveCopilotChat(id: "chat-0001", messages: [.init(role: "user", content: "Hi"), .init(role: "assistant", content: "Hello")])
        #expect(try await client.deleteCopilotChat(id: "chat-0001").isEmpty)

        let requests = transport.requests
        #expect(requests.map { $0.httpMethod ?? "" } == ["GET", "GET", "POST", "DELETE"])
        #expect(requests[1].url?.query == "id=chat-0001")
        #expect(requests[3].url?.query == "id=chat-0001")
        let save = requests[2]
        // The route's same-site check: a JSON body and no cross-site Origin.
        #expect(save.value(forHTTPHeaderField: "Content-Type")?.hasPrefix("application/json") == true)
        #expect(save.value(forHTTPHeaderField: "Origin") == nil)
        let body = try #require(save.httpBody)
        let decoded = try #require(try JSONSerialization.jsonObject(with: body) as? [String: Any])
        #expect(decoded["id"] as? String == "chat-0001")
        #expect((decoded["messages"] as? [[String: String]])?.map { $0["role"] ?? "" } == ["user", "assistant"])
    }

    @Test func saveRefusalThrows() async {
        let (client, _) = api { _ in (400, .json(#"{"success":false,"error":"Invalid conversation id."}"#)) }
        await #expect(throws: APIError.self) {
            try await client.saveCopilotChat(id: "bad", messages: [.init(role: "user", content: "Hi")])
        }
    }
}
