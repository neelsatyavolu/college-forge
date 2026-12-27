import Observation

/// The Decision board and the student's priorities. Weight changes show at once and are saved a moment after the
/// last one, one save at a time, so the server ends on the newest and only its reply is shown.
@MainActor
@Observable
final class DecisionBoardModel {
    private(set) var board: DecisionBoardResponse?
    private(set) var error: APIError?
    private(set) var saveFailed = false
    /// Weights changed here and not yet confirmed by the server.
    private var edited: DecisionWeights?
    private var edits = 0
    private var loads = 0
    private var saver: Task<Void, Never>?
    private let delay: Duration

    init(delay: Duration = .milliseconds(400)) {
        self.delay = delay
    }

    /// nil from a server without priorities.
    var weights: DecisionWeights? { edited ?? board?.weights }

    func load(api: APIClient) async {
        do {
            try await reload(api: api)
        } catch {
            let apiError = APIError.wrap(error)
            guard apiError != .cancelled, !Task.isCancelled else { return }
            if board == nil { self.error = apiError }
        }
    }

    func reload(api: APIClient) async throws {
        loads += 1
        let mine = loads
        let next = try await api.decisionBoard()
        guard mine == loads else { return }
        board = next
        error = nil
    }

    func change(_ weights: DecisionWeights, api: APIClient) {
        edited = weights
        edits += 1
        saveFailed = false
        if saver == nil { saver = Task { await save(api: api) } }
    }

    /// Waits for a save under way.
    func settle() async { await saver?.value }

    private func save(api: APIClient) async {
        defer { saver = nil }
        while let weights = edited {
            let mine = edits
            try? await Task.sleep(for: delay)
            guard mine == edits else { continue }
            do {
                let next = try await api.saveDecisionWeights(weights)
                guard mine == edits else { continue }
                loads += 1 // a board asked for before this save is out of date
                board = next
                edited = nil
            } catch {
                guard mine == edits else { continue }
                saveFailed = true
                return
            }
        }
    }
}
