import Observation

/// The Forge ranking for the List and its school pages, reloaded after every change to the majors that count.
@MainActor
@Observable
final class ForgeRankingModel {
    private(set) var response: ForgeRankingResponse?
    private(set) var error: APIError?
    /// Majors picked with no workspace to save them on.
    private var tried: [String]?
    /// Only the newest load may land.
    private var generation = 0

    func load(api: APIClient) async {
        do {
            try await reload(api: api)
        } catch {
            let apiError = APIError.wrap(error)
            guard apiError != .cancelled, !Task.isCancelled else { return }
            if response == nil { self.error = apiError }
        }
    }

    /// Saves the majors that count everywhere, then re-ranks.
    func setMajors(_ majors: [String], api: APIClient) async throws {
        if response?.workspace == false {
            tried = majors
        } else {
            try await api.saveRankingMajors(ForgeRankingRequest.save(majors: majors))
            tried = nil
        }
        try await reload(api: api)
    }

    /// Saves the majors that count at one school, then re-ranks. Empty goes back to the shared majors.
    func setMajors(_ majors: [String], school: Int, api: APIClient) async throws {
        try await api.saveRankingMajors(ForgeRankingRequest.save(majors: majors, school: school))
        try await reload(api: api)
    }

    private func reload(api: APIClient) async throws {
        generation += 1
        let mine = generation
        let next = try await api.forgeRanking(trying: tried)
        guard mine == generation else { return }
        response = next
        error = nil
    }
}
