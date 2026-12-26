import Foundation

// The AI writing check (public/hub/AiCheck.jsx AiCheckPanel, app/api/gptzero|pangram/scan).

enum EssayAiVerdict: String, Codable, Hashable, Sendable {
    case ai, mixed, human

    var words: String {
        switch self {
        case .ai: "Likely AI-written"
        case .mixed: "Mixed human and AI"
        case .human: "Likely human-written"
        }
    }
}

/// The latest check's totals, saved in the workspace (`essayAiChecks`). Shares are 0...1.
struct EssayAiCheck: Codable, Hashable, Sendable {
    /// Milliseconds since 1970.
    var checkedAt: Double
    /// Checks saved before Pangram support name no detector and came from GPTZero.
    var source: MoreDetector
    var verdict: EssayAiVerdict?
    var ai: Double
    /// Pangram's AI-assisted share, or GPTZero's mixed one.
    var mixed: Double
    var human: Double
    /// Words in the draft that was checked.
    var words: Int
}

extension EssayAiCheck {
    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        checkedAt = c.double(.checkedAt)
        source = MoreDetector(rawValue: c.string(.source)) ?? .gptzero
        verdict = EssayAiVerdict(rawValue: c.string(.verdict))
        ai = c.double(.ai)
        mixed = c.double(.mixed)
        human = c.double(.human)
        words = c.int(.words)
    }
}

/// `result` of a scan. The flagged passages come back once and are never saved, so they stay in the view's memory.
struct EssayScanResult: Decodable, Hashable, Sendable {
    /// Nil when the detector couldn't tell ("unknown").
    var verdict: EssayAiVerdict?
    var ai: Double
    var mixed: Double
    var human: Double
    var message: String
    var flagged: [String]
    /// Can be higher than `flagged.count`: the server sends only the first ones.
    var flaggedCount: Int

    private struct Flag: Decodable { var sentence: String }
    private enum CodingKeys: String, CodingKey { case verdict, ai, mixed, human, message, flagged, flaggedCount }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        verdict = EssayAiVerdict(rawValue: c.string(.verdict))
        ai = c.double(.ai)
        mixed = c.double(.mixed)
        human = c.double(.human)
        message = c.string(.message)
        flagged = c.array(.flagged, of: Flag.self).map(\.sentence)
        flaggedCount = max(c.int(.flaggedCount), flagged.count)
    }
}

struct EssayScanReply: Decodable, Sendable {
    var data: Workspace
    var result: EssayScanResult
}

enum EssayAiCheckRules {
    /// The server refuses shorter drafts.
    static let minimumWords = 50

    static func percent(_ share: Double) -> String { "\(Int((share * 100).rounded()))%" }

    /// "3 flagged passages" (Pangram) or "1 flagged sentence" (GPTZero).
    static func flaggedLabel(_ count: Int, _ detector: MoreDetector) -> String {
        "\(count) flagged \(detector.flagUnit)\(count == 1 ? "" : "s")"
    }
}

extension MoreDetector {
    var mixedLabel: String { self == .pangram ? "AI-assisted" : "Mixed" }
    var flagUnit: String { self == .pangram ? "passage" : "sentence" }
}

extension APIClient {
    /// Checks the saved draft, so save it first. Pangram can take over two minutes.
    func scanEssay(id: String, with detector: MoreDetector) async throws -> EssayScanReply {
        try await post(detector.path + "/scan", body: ["essayId": id], timeout: 180)
    }
}
