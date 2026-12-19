import Foundation
import Testing
@testable import Forge

@Suite("Delete account")
struct MoreDeleteAccountTests {
    private func client(_ transport: MockTransport) -> APIClient {
        let manager = TokenManager(store: MemoryTokenStore(), devToken: "t") { _ in throw APIError.signedOut }
        return APIClient(config: testConfig, transport: transport, tokens: manager)
    }

    @Test func onlyTheExactWordConfirms() {
        #expect(MoreDeleteAccount.isConfirmed("DELETE"))
        #expect(MoreDeleteAccount.isConfirmed("  DELETE \n"))
        #expect(!MoreDeleteAccount.isConfirmed("delete"))
        #expect(!MoreDeleteAccount.isConfirmed("DELET"))
        #expect(!MoreDeleteAccount.isConfirmed(""))
    }

    @Test func sendsTheConfirmationAndWhatTheScreenShows() async throws {
        let transport = MockTransport { _ in (200, .json(#"{"success":true,"error":null}"#)) }
        try await client(transport).deleteAccount(email: "student@forge.invalid", draftStorageKey: "draft-key-1")
        let request = try #require(transport.requests.first)
        #expect(request.httpMethod == "DELETE")
        #expect(request.url?.path() == "/api/me")
        #expect(request.value(forHTTPHeaderField: "Content-Type")?.hasPrefix("application/json") == true)
        let body = try #require(request.jsonBody)
        #expect(body.keys.sorted() == ["confirm", "expect"])
        #expect(body["confirm"] as? String == "DELETE")
        let expect = try #require(body["expect"] as? [String: Any])
        #expect(expect.keys.sorted() == ["draftStorageKey", "email"])
        #expect(expect["email"] as? String == "student@forge.invalid")
        #expect(expect["draftStorageKey"] as? String == "draft-key-1")
    }

    @MainActor
    @Test func forgetsThisPhonesCopiesOfTheWorkspace() throws {
        let defaults = try #require(UserDefaults(suiteName: "forge.delete-account.test"))
        defer { defaults.removePersistentDomain(forName: "forge.delete-account.test") }
        let directory = FileManager.default.temporaryDirectory.appending(path: "forge-delete-\(UUID().uuidString)", directoryHint: .isDirectory)
        defer { try? FileManager.default.removeItem(at: directory) }
        let journal = try #require(EssayDraftJournal(key: "ws-key-1", directory: directory))
        #expect(journal.write(["ca-1": "Unsent draft"]))
        SetupIntakeDraft(form: SetupIntakeForm()).save("ws-key-1", defaults: defaults)
        SetupIntakeDraft(form: SetupIntakeForm()).save("other-key", defaults: defaults)

        MoreDeleteAccount.forgetLocalCopies(draftStorageKey: "ws-key-1", defaults: defaults, journalDirectory: directory)

        #expect(try journal.load().get().isEmpty)
        #expect(SetupIntakeDraft.load("ws-key-1", defaults: defaults) == nil)
        #expect(SetupIntakeDraft.load("other-key", defaults: defaults) != nil, "another workspace's form stays")
    }

    @Test func aServerFailureShowsItsMessage() async throws {
        let transport = MockTransport { _ in (500, .json(#"{"success":false,"error":"Couldn't finish deleting your account. Try again."}"#)) }
        await #expect(throws: APIError.server(status: 500, message: "Couldn't finish deleting your account. Try again.")) {
            try await client(transport).deleteAccount(email: "student@forge.invalid", draftStorageKey: "k")
        }
    }
}
