import Foundation
import Observation

/// The Scattergrams screen's data and live lookups. It describes real classmates, so it lives only as long as the
/// screen: never cached, logged or shared.
@MainActor
@Observable
final class ScattergramsModel {
    enum LookupState: Equatable {
        case loading
        case failed(ScatterLookupFailure)
    }

    private(set) var loaded = false
    private(set) var loadError: APIError?
    private(set) var doc: ScattergramDoc?
    private(set) var connection: ScatterConnection?
    /// The server's sentence after a sign-in expired, until the student reconnects.
    private(set) var reconnectMessage: String?
    private(set) var lookups: [String: LookupState] = [:]
    /// "Refreshing 2 of 12" while a batch runs, then how it ended.
    private(set) var progress: String?
    private(set) var isBatching = false
    var error: APIError?

    @ObservationIgnored private let api: APIClient
    @ObservationIgnored private let onSignedOut: () -> Void
    /// The server allows one lookup a second.
    @ObservationIgnored private let pause: Duration

    init(api: APIClient, pause: Duration = .milliseconds(1100), onSignedOut: @escaping () -> Void = {}) {
        self.api = api
        self.pause = pause
        self.onSignedOut = onSignedOut
    }

    func load() async {
        let api = api
        // Not knowing about the connection only hides the lookup buttons, so it isn't an error.
        async let connected = try? api.scatterConnection()
        do {
            let fresh = try await api.scattergrams()
            let connection = await connected ?? nil
            guard !Task.isCancelled else { return }
            // A lookup that finished meanwhile has newer data than this reply.
            if !isBatching, !lookups.values.contains(.loading) { doc = fresh }
            self.connection = connection
            if connection != nil { reconnectMessage = nil }
            loaded = true
            loadError = nil
        } catch {
            let failure = handle(error)
            guard failure != .cancelled else { return }
            if loaded { self.error = failure } else { loadError = failure }
        }
    }

    /// Looks up one school. Returns what went wrong, or nil.
    @discardableResult
    func lookUp(_ slug: String, refresh: Bool = false, scid: String? = nil) async -> ScatterLookupFailure? {
        guard lookups[slug] != .loading else { return nil }
        lookups[slug] = .loading
        do {
            switch try await api.lookupScattergram(slug: slug, refresh: refresh, scid: scid) {
            case .found(let doc):
                self.doc = doc
                lookups[slug] = nil
                return nil
            case .failed(let failure):
                lookups[slug] = .failed(failure)
                if failure.endsConnection {
                    connection = nil
                    if failure.code == "reconnect" { reconnectMessage = failure.message }
                }
                return failure
            }
        } catch {
            let failure = ScatterLookupFailure(message: handle(error).message, code: "request")
            lookups[slug] = .failed(failure)
            return failure
        }
    }

    /// Looks up every school that has no data yet.
    func lookUpAll(_ slugs: [String]) async {
        await batch(slugs, refresh: false, verb: "Looking up", empty: nil)
    }

    /// Fetches the list again, skipping schools fetched within the hour: their data hasn't changed, and it saves the
    /// hourly limit.
    func refreshList(_ slugs: [String], now: Date = .now) async {
        let stale = slugs.filter { slug in
            guard let fetched = doc?.colleges[slug]?.fetchedAt else { return true }
            return now.timeIntervalSince(fetched) >= 3600
        }
        await batch(stale, refresh: true, verb: "Refreshing", empty: "All refreshed in the last hour")
    }

    private func batch(_ slugs: [String], refresh: Bool, verb: String, empty: String?) async {
        guard !isBatching else { return }
        guard !slugs.isEmpty else { progress = empty; return }
        isBatching = true
        defer { isBatching = false }
        var failed = 0
        for (index, slug) in slugs.enumerated() {
            progress = "\(verb) \(index + 1) of \(slugs.count)"
            if let failure = await lookUp(slug, refresh: refresh) {
                failed += 1
                if failure.stopsBatch {
                    progress = failure.message
                    return
                }
            }
            if index < slugs.count - 1 {
                try? await Task.sleep(for: pause)
                if Task.isCancelled { progress = nil; return }
            }
        }
        progress = failed > 0 ? "\(failed) couldn’t be found" : nil
    }

    func disconnect() async {
        do {
            try await api.disconnectScattergrams()
            connection = nil
            progress = nil
        } catch { self.error = handle(error) }
    }

    func deleteAll() async {
        do {
            try await api.deleteScattergrams()
            doc = nil
            lookups = [:]
        } catch { self.error = handle(error) }
    }

    private func handle(_ error: any Error) -> APIError {
        let failure = APIError.wrap(error)
        if failure == .signedOut { onSignedOut() }
        return failure
    }
}
