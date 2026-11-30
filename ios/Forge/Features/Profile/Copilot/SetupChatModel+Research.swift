import Foundation

/// Research: Forge's server researches the list (app/api/ai/research-run) and keeps going after the app
/// closes; the app only shows progress. When the server can't run it, the app researches here instead.
extension SetupChatModel {
    func runResearch() async {
        busy = true
        error = nil
        retry = nil
        status = SetupChat.researchStatus
        do {
            switch try await research.start() {
            case .fallback:
                await runResearchHere()
            case .running(var view):
                while true {
                    cards = view.cards
                    if view.finished { break }
                    status = view.error.isEmpty ? SetupChat.researchStatus : "Retrying a few schools (\(view.error))"
                    if !view.error.isEmpty, !view.active { throw APIError.server(status: 200, message: view.error) }
                    try await Task.sleep(for: SetupChat.pollInterval)
                    if stopped { throw CancellationError() }
                    if let next = try? await research.poll() { view = next }
                }
                // One more check hands this device the newest sign-in and lets Forge delete its stored copy.
                _ = try? await research.poll()
                await afterResearch(failed: view.stuck)
            }
        } catch is CancellationError {
            // The screen closed; the server keeps researching.
            busy = false
            status = ""
        } catch {
            self.error = Self.message(error)
            busy = false
            status = ""
        }
    }

    /// Finishes research: the AI recommends rounds, unless some schools failed.
    private func afterResearch(failed: Int) async {
        await reload()
        busy = false
        status = ""
        if failed > 0 {
            error = "Research didn't finish for \(failed) \(failed == 1 ? "school" : "schools") because the AI didn't answer."
            return
        }
        let ok = await send(SetupChat.researchDone)
        // The AI must answer with a recommendation; without one the phase can't move, so offer a retry.
        if ok, phase == "research" { error = "The AI didn't suggest an early plan yet." }
    }

    /// The on-device fallback: researches each school while the student watches, six at a time; resumes
    /// where it stopped.
    private func runResearchHere() async {
        status = "Researching your schools…"
        do {
            let steps = try await store.api.setupResearchSteps(action: "start")
            await reload()
            cards = (snapshot?.research ?? []).map {
                SetupResearchCard(slug: $0.slug, name: $0.name, stage: Self.stage($0), facts: $0.facts, round: $0.round)
            }
            researchQueue = steps
            researchRunning = []
            researchFailed = []
            await withTaskGroup(of: Void.self) { group in
                for _ in 0..<SetupChat.researchConcurrency {
                    group.addTask { await self.researchWorker() }
                }
            }
            await afterResearch(failed: researchFailed.count)
        } catch {
            self.error = Self.message(error)
            busy = false
            status = ""
        }
    }

    /// Takes schools off the shared queue until it's empty.
    private func researchWorker() async {
        while !researchQueue.isEmpty {
            let step = researchQueue.removeFirst()
            if researchRunning.contains(step.slug) { continue }
            researchRunning.insert(step.slug)
            let next = await researchOne(step)
            researchRunning.remove(step.slug)
            switch next {
            case .none: researchFailed.insert(step.slug)
            case .some(.some(let again)): researchQueue.append(again)
            case .some(.none): break
            }
        }
    }

    /// Runs one school's research request. nil: the AI didn't answer (stays queued). `.some(step)`: run it
    /// again; `.some(nil)`: finished for now.
    private func researchOne(_ step: SetupResearchStep) async -> SetupResearchStep?? {
        update(step.slug) { $0.stage = "searching" }
        do {
            try await stream([.init(role: "user", content: step.prompt)], mode: "research") { [weak self] event in
                switch event {
                case .tool(let name, _) where name == "web_fetch":
                    self?.update(step.slug) { $0.stage = "reading" }
                case .research(let slug, let stage, let facts):
                    self?.update(slug) { $0.stage = stage; $0.note = "\(facts) facts saved"; $0.facts = 0 }
                default: break
                }
            }
        } catch {
            // A failed AI call (rate limit, network) isn't an attempt: the school stays queued for "Try again".
            update(step.slug) { $0.stage = "queued"; $0.note = "The AI didn't answer. It will retry." }
            return nil
        }
        let after = (try? await store.api.setupResearchSteps(action: "attempt", slug: step.slug)) ?? []
        if let again = after.first(where: { $0.slug == step.slug }) { return .some(again) }
        if let state = try? await store.api.setupResearchStates().first(where: { $0.slug == step.slug }) {
            update(step.slug) { $0.stage = Self.stage(state); $0.facts = state.facts; $0.note = "" }
        } else {
            update(step.slug) { $0.stage = "done"; $0.note = "" }
        }
        return .some(nil)
    }

    private func update(_ slug: String, _ change: (inout SetupResearchCard) -> Void) {
        guard let i = cards.firstIndex(where: { $0.slug == slug }) else { return }
        change(&cards[i])
    }

    static func stage(_ s: SetupResearchState) -> String {
        s.complete ? "done" : s.needsReview ? "needs_review" : "queued"
    }
}
