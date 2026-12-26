import Foundation

/// One line of the "verify-duo" reply (app/api/applications/route.ts `verifyDuoStream`): the code to type into Duo
/// Mobile while the push waits, then the check's answer.
enum DuoStreamLine: Sendable {
    case code(String)
    case finished(ApplicationsResponse)

    private struct Peek: Decodable {
        var duoCode: String?
        var success: Bool?
        var error: String?
    }

    /// Nil for a line that says nothing. Throws when the check failed.
    static func parse(_ line: String) throws -> DuoStreamLine? {
        let data = Data(line.utf8)
        guard let peek = try? JSONDecoder().decode(Peek.self, from: data) else { return nil }
        if let code = peek.duoCode { return .code(code) }
        guard let success = peek.success else { return nil }
        guard success else { throw failure(peek.error) }
        return .finished(try JSONDecoder().decode(ApplicationsResponse.self, from: data))
    }

    static func failure(_ message: String? = nil) -> APIError {
        .server(status: 200, message: message ?? "Verifying with Duo failed. Try again.")
    }
}

extension APIClient {
    /// POST /api/applications {action: "verify-duo"}. Waits up to two minutes for the student to approve the push.
    func verifyDuo(id: String, onCode: @MainActor (String) -> Void) async throws -> ApplicationsResponse {
        let request = try APIRequest.json("POST", "/api/applications", ["action": "verify-duo", "id": id], timeout: 150)
        let (bytes, _) = try await stream(request)
        do {
            for try await line in bytes.lines {
                switch try DuoStreamLine.parse(line) {
                case .code(let code): await onCode(code)
                case .finished(let response): return response
                case nil: continue
                }
            }
        } catch {
            throw APIError.wrap(error)
        }
        throw DuoStreamLine.failure()
    }
}
