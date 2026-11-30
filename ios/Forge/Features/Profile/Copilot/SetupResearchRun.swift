import Foundation

/// Progress of the server's research run (`view` in app/api/ai/research-run/route.ts).
struct SetupRunView: Decodable, Hashable, Sendable {
    var active = false
    var finished = false
    var error = ""
    var cards: [SetupResearchCard] = []

    init(active: Bool = false, finished: Bool = false, error: String = "", cards: [SetupResearchCard] = []) {
        self.active = active
        self.finished = finished
        self.error = error
        self.cards = cards
    }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        active = c.bool(.active)
        finished = c.bool(.finished)
        error = c.string(.error)
        cards = c.array(.cards, of: Card.self).map {
            SetupResearchCard(slug: $0.slug, name: $0.name, stage: $0.stage, facts: $0.facts, round: $0.round)
        }
    }

    /// Schools the run couldn't research (still waiting once it finished).
    var stuck: Int { cards.filter { $0.stage == "queued" }.count }

    private struct Card: Decodable {
        var slug: String
        var name: String
        var stage: String
        var facts: Int
        var round: String

        init(from decoder: any Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            slug = c.string(.slug)
            guard !slug.isEmpty else { throw DecodingError.dataCorrupted(.init(codingPath: c.codingPath, debugDescription: "No slug")) }
            name = c.string(.name, slug)
            stage = c.string(.stage, "queued")
            facts = c.int(.facts)
            round = c.string(.round)
        }

        private enum CodingKeys: String, CodingKey { case slug, name, stage, facts, round }
    }

    private enum CodingKeys: String, CodingKey { case active, finished, error, cards }
}

/// The cookie that binds this device to the AI sign-in the server stored for research (`forge_research_bind`).
/// Only the device holding it trades rotated tokens with the stored copy, so it's kept in the Keychain per
/// Forge account, apart from the More tab's provider cookies.
final class SetupResearchBinding: @unchecked Sendable {
    static let cookieName = "forge_research_bind"

    private let keychain: Keychain
    private let account: String
    private let lock = NSLock()

    init(baseURL: URL, accountEmail: String, keychain: Keychain = Keychain()) {
        self.keychain = keychain
        self.account = "research-bind:\(baseURL.host() ?? "forge"):\(accountEmail.lowercased())"
    }

    var value: String? {
        lock.withLock { keychain.value(String.self, for: account) }
    }

    /// Keeps a new binding, or forgets it when the server deletes or expires it.
    func capture(_ response: HTTPURLResponse, now: Date = .now) {
        guard let change = Self.change(in: response, now: now) else { return }
        lock.withLock {
            if let value = change {
                keychain.setValue(value, for: account)
            } else {
                keychain.remove(account)
            }
        }
    }

    /// What a reply does to the binding: nil leaves it, `.some(nil)` deletes it, `.some(value)` sets it.
    static func change(in response: HTTPURLResponse, now: Date = .now) -> String?? {
        guard let url = response.url else { return nil }
        let fields = response.allHeaderFields.reduce(into: [String: String]()) { result, pair in
            if let key = pair.key as? String, let value = pair.value as? String { result[key] = value }
        }
        guard let cookie = HTTPCookie.cookies(withResponseHeaderFields: fields, for: url).last(where: { $0.name == cookieName }) else { return nil }
        let expired = cookie.expiresDate.map { $0 <= now } ?? false
        return .some(expired || cookie.value.isEmpty ? nil : cookie.value)
    }
}

/// Starts and follows research on Forge's server (`/api/ai/research-run`), which keeps going after the app
/// closes. Sends the account's AI sign-in cookies the way `/api/ai/chat` gets them, plus the binding cookie.
struct SetupResearchRunClient: Sendable {
    let ai: MoreAIClient
    let binding: SetupResearchBinding

    init(ai: MoreAIClient, accountEmail: String, keychain: Keychain = Keychain()) {
        self.ai = ai
        self.binding = SetupResearchBinding(baseURL: ai.api.config.baseURL, accountEmail: accountEmail, keychain: keychain)
    }

    enum Start: Equatable, Sendable {
        case running(SetupRunView)
        /// The server can't run research in the background; run it on the device instead.
        case fallback
    }

    /// The "start" body: the student's provider and model picks, like `ocProviderBody` on the web.
    static func startBody(_ prefs: MoreAIPreferences) -> [String: JSONValue] {
        var body: [String: JSONValue] = ["action": .string("start")]
        if let p = prefs.preferred, p == .codex || p == .grok { body["provider"] = .string(p.rawValue) }
        for p in [MoreAIProvider.grok, .codex] {
            if let model = prefs.models[p], !model.isEmpty { body["\(p.rawValue)Model"] = .string(model) }
        }
        return body
    }

    func start() async throws -> Start {
        let request = try APIRequest.json("POST", "/api/ai/research-run", Self.startBody(MoreAIPreferences.load()), timeout: 60)
        do {
            return .running(try await send(request))
        } catch let error as APIError {
            if case .server(503, _) = error { return .fallback }
            throw error
        }
    }

    /// Progress; the server restarts workers that stopped.
    func poll() async throws -> SetupRunView {
        try await send(APIRequest("GET", "/api/ai/research-run"))
    }

    private func send(_ request: APIRequest) async throws -> SetupRunView {
        var r = request
        let cookies = [ai.jar.headerValue, binding.value.map { "\(SetupResearchBinding.cookieName)=\($0)" }].compactMap { $0 }
        if !cookies.isEmpty { r.headers["Cookie"] = cookies.joined(separator: "; ") }
        let (data, response) = try await ai.api.send(r)
        ai.jar.capture(response)
        binding.capture(response)
        try APIClient.checkEnvelope(data)
        do { return try JSONDecoder().decode(SetupRunView.self, from: data) } catch { throw APIError.wrap(error) }
    }
}
