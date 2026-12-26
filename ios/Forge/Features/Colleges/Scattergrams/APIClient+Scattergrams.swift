import Foundation

/// The student's saved scattergrams (live lookups are in ScatterConnection.swift). Never log or cache the reply: it describes real classmates.
extension APIClient {
    /// The saved scattergrams, or nil when there are none.
    func scattergrams() async throws -> ScattergramDoc? {
        try await get("/api/workspace/scattergrams", as: ScattergramsResponse.self).data
    }

    /// Deletes every saved scattergram from this workspace.
    func deleteScattergrams() async throws {
        let (data, _) = try await send(APIRequest("DELETE", "/api/workspace/scattergrams"))
        try Self.checkEnvelope(data)
    }
}
