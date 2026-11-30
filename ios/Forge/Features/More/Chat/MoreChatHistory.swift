import Foundation

/// A saved Copilot conversation in the History list (GET /api/workspace/copilot-chats, lib/copilot-history.ts).
struct MoreChatSummary: Decodable, Hashable, Sendable, Identifiable {
    var id: String
    var title: String
    /// ISO-8601 timestamp.
    var updatedAt: String
    var count: Int

    init(id: String, title: String, updatedAt: String, count: Int) {
        self.id = id
        self.title = title
        self.updatedAt = updatedAt
        self.count = count
    }

    private enum CodingKeys: String, CodingKey { case id, title, updatedAt, count }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.string(.id)
        title = c.string(.title, "Conversation")
        updatedAt = c.string(.updatedAt)
        count = c.int(.count)
    }
}

/// One saved conversation with its messages (GET ?id=).
struct MoreSavedChat: Decodable, Sendable {
    struct Turn: Decodable, Sendable {
        var role: String
        var content: String

        private enum CodingKeys: String, CodingKey { case role, content }

        init(from decoder: any Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            role = c.string(.role)
            content = c.string(.content)
        }
    }

    var id: String
    var title: String
    var messages: [Turn]

    private enum CodingKeys: String, CodingKey { case id, title, messages }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.string(.id)
        title = c.string(.title)
        messages = c.array(.messages)
    }

    /// The messages as chat bubbles; anything that isn't a user or assistant turn with text is skipped.
    var chatMessages: [MoreChatMessage] {
        messages.compactMap { turn in
            guard let role = MoreChatMessage.Role(rawValue: turn.role),
                  !turn.content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
            return MoreChatMessage(role: role, content: turn.content)
        }
    }
}

enum MoreChatHistory {
    /// A new conversation id. The server accepts `^[a-zA-Z0-9_-]{8,64}$`; a UUID string fits.
    static func newID() -> String { UUID().uuidString }

    static func isValidID(_ id: String) -> Bool {
        (8...64).contains(id.count) && id.unicodeScalars.allSatisfy { allowed.contains($0) }
    }

    private static let allowed = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")

    /// What a save sends: only user and assistant turns with text, as the server keeps them.
    static func savable(_ messages: [MoreChatMessage]) -> [MoreAIClient.ChatTurn] {
        messages
            .filter { !$0.content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
            .map { MoreAIClient.ChatTurn(role: $0.role.rawValue, content: $0.content) }
    }

    /// When a chat was last saved, like the web: a time today, "Yesterday", else a short date (with the year
    /// when it isn't this year).
    static func when(_ iso: String, now: Date = Date(), calendar: Calendar = .current, locale: Locale = Locale(identifier: "en_US")) -> String {
        guard let date = parse(iso) else { return "" }
        let days = calendar.dateComponents([.day], from: calendar.startOfDay(for: date), to: calendar.startOfDay(for: now)).day ?? 0
        if days == 0 { return format(date, "h:mm a", calendar: calendar, locale: locale) }
        if days == 1 { return "Yesterday" }
        let sameYear = calendar.component(.year, from: date) == calendar.component(.year, from: now)
        return format(date, sameYear ? "MMM d" : "MMM d, yyyy", calendar: calendar, locale: locale)
    }

    static func meta(_ chat: MoreChatSummary, isCurrent: Bool, now: Date = Date()) -> String {
        [when(chat.updatedAt, now: now), "\(chat.count) message\(chat.count == 1 ? "" : "s")", isCurrent ? "open now" : ""]
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
    }

    private static func parse(_ iso: String) -> Date? {
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return fractional.date(from: iso) ?? ISO8601DateFormatter().date(from: iso)
    }

    private static func format(_ date: Date, _ pattern: String, calendar: Calendar, locale: Locale) -> String {
        let f = DateFormatter()
        f.calendar = calendar
        f.timeZone = calendar.timeZone
        f.locale = locale
        f.dateFormat = pattern
        return f.string(from: date)
    }
}

extension APIClient {
    private static let copilotChatsPath = "/api/workspace/copilot-chats"

    /// Saved conversations, newest first.
    func copilotChats() async throws -> [MoreChatSummary] {
        try await get(Self.copilotChatsPath, as: DataEnvelope<[MoreChatSummary]>.self).data
    }

    func copilotChat(id: String) async throws -> MoreSavedChat {
        try await get(Self.copilotChatsPath, query: [URLQueryItem(name: "id", value: id)], as: DataEnvelope<MoreSavedChat>.self).data
    }

    /// Saves a conversation, replacing an earlier save with the same id. JSON with no Origin header passes the
    /// route's same-site check (lib/same-site.ts), as the app's other writes do.
    func saveCopilotChat(id: String, messages: [MoreAIClient.ChatTurn]) async throws {
        struct Body: Encodable { var id: String; var messages: [MoreAIClient.ChatTurn] }
        let (data, _) = try await send(.json("POST", Self.copilotChatsPath, Body(id: id, messages: messages)))
        try APIClient.checkEnvelope(data)
    }

    /// Deletes one conversation and returns the list that's left.
    func deleteCopilotChat(id: String) async throws -> [MoreChatSummary] {
        try await decode(DataEnvelope<[MoreChatSummary]>.self, from: APIRequest("DELETE", Self.copilotChatsPath, query: [URLQueryItem(name: "id", value: id)])).data
    }
}
