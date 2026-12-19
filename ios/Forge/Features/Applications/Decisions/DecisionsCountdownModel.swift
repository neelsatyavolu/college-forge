import Foundation
import Observation

/// Runs the release countdown's portal checks (ReleaseCountdown in public/hub/Decisions.jsx). `tick` is
/// called about once a second while the Decisions screen is on screen and the app is active. The server's
/// own check a minute after a release skips a school checked since then, so it only runs when nobody watched.
@MainActor
@Observable
final class DecisionsCountdownModel {
    private(set) var runs: [Date: DecisionCountdown.Run] = [:]
    /// Releases this screen counted down to, so their first check goes 5 seconds past zero.
    private(set) var watched: Set<Date> = []
    /// Bumped when a check finds a posted decision.
    private(set) var found = 0

    func tick(_ groups: [DecisionCountdown.Group], now: Date, store: WorkspaceStore) {
        for group in groups {
            if group.at > now {
                watched.insert(group.at)
                continue
            }
            let ids = group.checkableIds
            let run = runs[group.at]
            guard !ids.isEmpty, run?.checking != true else { continue }
            if now >= DecisionCountdown.due(at: group.at, run: run, watched: watched.contains(group.at)) {
                check(group.at, ids: ids, store: store)
            }
        }
    }

    private func check(_ at: Date, ids: [String], store: WorkspaceStore) {
        let tries = (runs[at]?.tries ?? 0) + 1
        runs[at, default: .init()].checking = true
        runs[at]?.tries = tries
        Task {
            do {
                let response = try await store.perform(.check(ids: ids))
                let failed = DecisionCountdown.failedNames(response.checked ?? [])
                runs[at] = .init(tries: tries, nextAt: Date().addingTimeInterval(DecisionCountdown.retry), failed: failed)
                if ids.contains(where: { store.application(id: $0)?.decision.state == .hidden }) {
                    found += 1
                    Haptics.success()
                }
            } catch {
                let message = APIError.wrap(error).message
                runs[at] = .init(tries: tries, nextAt: Date().addingTimeInterval(2 * DecisionCountdown.retry),
                                 error: message.isEmpty ? "The check didn't go through." : message)
            }
        }
    }
}
