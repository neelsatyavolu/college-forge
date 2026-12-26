import Foundation

/// GET /api/workspace/scattergrams/connect: which platform is connected and until when. Never the sign-in itself.
/// Connecting needs a bookmark in a computer's browser, so the app can only use or end a connection.
struct ScatterConnection: Decodable, Hashable, Sendable {
    var platform: ScatterPlatform
    /// Milliseconds since 1970.
    var expiresAt: Double

    /// "Connected to Scoir until Jan 20", or a time within the last day.
    func label(now: Date = .now) -> String {
        let end = Date(milliseconds: expiresAt)
        let until = end.timeIntervalSince(now) < 86_400
            ? end.formatted(date: .omitted, time: .shortened)
            : end.formatted(.dateTime.month(.abbreviated).day())
        return "Connected to \(platform.name) until \(until)"
    }
}

/// A platform's college that might be the one asked for.
struct ScatterCandidate: Decodable, Hashable, Identifiable, Sendable {
    var scid: String
    var name: String
    var state: String?

    var id: String { scid }
    var label: String { state.flatMap { $0.isEmpty ? nil : "\(name) (\($0))" } ?? name }
}

/// Why a lookup found nothing, in the server's words.
struct ScatterLookupFailure: Hashable, Sendable {
    /// Codes after which looking up more schools can't work either (public/hub/Scattergrams.jsx).
    private static let stopping: Set<String> = ["reconnect", "not_connected", "not_enabled", "busy", "rate_limited", "full", "request"]

    var message: String
    var code = ""
    var candidates: [ScatterCandidate] = []

    var stopsBatch: Bool { Self.stopping.contains(code) }
    var endsConnection: Bool { code == "reconnect" || code == "not_connected" }
}

enum ScatterLookupOutcome: Sendable {
    case found(ScattergramDoc)
    case failed(ScatterLookupFailure)
}

/// POST /lookup. Most failures come back as 200 with `success: false`, a `code` and sometimes `candidates`.
struct ScatterLookupReply: Decodable, Sendable {
    let outcome: ScatterLookupOutcome

    private struct Found: Decodable { var scattergrams: ScattergramDoc }
    private enum CodingKeys: String, CodingKey { case success, data, error, code, candidates }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        if c.bool(.success) {
            outcome = .found(try c.decode(Found.self, forKey: .data).scattergrams)
        } else {
            outcome = .failed(ScatterLookupFailure(message: c.string(.error, "Couldn't look that up. Try again."), code: c.string(.code),
                                                   candidates: c.array(.candidates)))
        }
    }
}

extension APIClient {
    /// The connected platform, or nil.
    func scatterConnection() async throws -> ScatterConnection? {
        struct Reply: Decodable { var data: ScatterConnection? }
        return try await get("/api/workspace/scattergrams/connect", as: Reply.self).data
    }

    /// Forgets the saved sign-in. Schools already looked up stay.
    func disconnectScattergrams() async throws {
        try await send(APIRequest("DELETE", "/api/workspace/scattergrams/connect"))
    }

    /// One college from the connected platform. `scid` picks one of an earlier reply's candidates.
    func lookupScattergram(slug: String, refresh: Bool = false, scid: String? = nil) async throws -> ScatterLookupOutcome {
        struct Body: Encodable {
            var slug: String
            var refresh: Bool?
            var scid: String?
        }
        let request = try APIRequest.json("POST", "/api/workspace/scattergrams/lookup",
                                          Body(slug: slug, refresh: refresh ? true : nil, scid: scid), timeout: 90)
        do {
            let (data, _) = try await send(request)
            return try JSONDecoder().decode(ScatterLookupReply.self, from: data).outcome
        } catch APIError.rateLimited(let message) {
            return .failed(ScatterLookupFailure(message: message, code: "rate_limited"))
        } catch APIError.server(409, let message) {
            return .failed(ScatterLookupFailure(message: message, code: "full"))
        }
    }
}
