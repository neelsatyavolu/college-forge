import SwiftUI

/// The last AI writing check of this essay and a button per connected detector. Each check sends the saved draft to
/// the student's own GPTZero or Pangram account.
struct EssayAiCheckPanel: View {
    let essayID: String
    let words: Int
    /// Saves the draft first; false when it couldn't be saved.
    let saveDraft: () async -> Bool

    @Environment(WorkspaceStore.self) private var store
    @Environment(Router.self) private var router
    @State private var statuses: [MoreDetector: MoreDetectorStatus] = [:]
    @State private var running: MoreDetector?
    @State private var latest: (detector: MoreDetector, result: EssayScanResult)?
    @State private var showingFlags = false
    @State private var error: APIError?

    private var saved: EssayAiCheck? { store.workspace.essayAiChecks[essayID] }
    private var connected: [MoreDetector] { MoreDetector.allCases.filter { statuses[$0]?.connected == true } }

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            Text(title).font(.forgeSans(.subheadline).weight(.medium)).foregroundStyle(Theme.ink)
            if let latest {
                if latest.result.verdict != nil {
                    EssayAiShares(ai: latest.result.ai, mixed: latest.result.mixed, human: latest.result.human, detector: latest.detector)
                }
                flags(latest.result, latest.detector)
            } else if let saved, saved.verdict != nil {
                EssayAiShares(ai: saved.ai, mixed: saved.mixed, human: saved.human, detector: saved.source)
                Text("\(Date(milliseconds: saved.checkedAt).formatted(.dateTime.month(.abbreviated).day())) · \(saved.words) words")
                    .font(.forgeSans(.footnote)).foregroundStyle(Theme.muted)
            }
            actions
            if let error { Text(error.message).font(.forgeSans(.footnote)).foregroundStyle(Theme.danger) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .task { await loadStatuses() }
        .sheet(isPresented: $showingFlags) {
            if let latest { EssayFlaggedSheet(result: latest.result, detector: latest.detector) }
        }
    }

    private var title: String {
        if let latest { return "\(latest.result.verdict?.words ?? "No clear answer") · \(latest.detector.name)" }
        if let saved, let verdict = saved.verdict { return "\(verdict.words) · \(saved.source.name)" }
        return "AI writing check"
    }

    @ViewBuilder private func flags(_ result: EssayScanResult, _ detector: MoreDetector) -> some View {
        if result.flaggedCount > 0 {
            Button("Show \(EssayAiCheckRules.flaggedLabel(result.flaggedCount, detector))") { showingFlags = true }
                .font(.forgeSans(.footnote))
        } else {
            Text("No \(detector.flagUnit)s flagged").font(.forgeSans(.footnote)).foregroundStyle(Theme.muted)
        }
        if !result.message.isEmpty {
            Text("\(detector.name): \(result.message)").font(.forgeSans(.footnote)).foregroundStyle(Theme.muted)
        }
    }

    @ViewBuilder private var actions: some View {
        if !connected.isEmpty {
            HStack(spacing: Theme.Spacing.xs) {
                ForEach(connected) { detector in
                    Button { run(detector) } label: {
                        HStack(spacing: Theme.Spacing.xxs) {
                            if running == detector { ProgressView().controlSize(.mini) }
                            Text(running == detector ? "Checking…" : "Check with \(detector.name)")
                        }
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.small)
                    .disabled(running != nil || words < EssayAiCheckRules.minimumWords)
                }
            }
            Text(words < EssayAiCheckRules.minimumWords
                 ? "Write at least \(EssayAiCheckRules.minimumWords) words to check."
                 : "Sends this draft to your own account. Detectors make mistakes, more so on short or heavily edited text.")
                .font(.forgeSans(.footnote)).foregroundStyle(Theme.muted)
        } else if !statuses.isEmpty {
            let failed = MoreDetector.allCases.first { statuses[$0]?.failed == true }
            Button(failed.map { "\($0.name) sign-in failed. Fix it in More" } ?? "Connect GPTZero or Pangram to check for AI writing") {
                router.openMore(.detectors)
            }
            .font(.forgeSans(.footnote))
        }
    }

    private func loadStatuses() async {
        let api = store.api
        async let gptzero = try? api.moreDetectorStatus(.gptzero)
        async let pangram = try? api.moreDetectorStatus(.pangram)
        let loaded: [MoreDetector: MoreDetectorStatus?] = await [.gptzero: gptzero, .pangram: pangram]
        guard !Task.isCancelled else { return }
        statuses = loaded.compactMapValues { $0 }
    }

    private func run(_ detector: MoreDetector) {
        guard running == nil else { return }
        running = detector
        error = nil
        Task {
            defer { running = nil }
            guard await saveDraft() else {
                error = .server(status: 0, message: "Your draft hasn’t saved yet. Try again once it has.")
                return
            }
            do {
                latest = (detector, try await store.scanEssay(id: essayID, with: detector))
                Haptics.success()
            } catch {
                self.error = APIError.wrap(error)
                Haptics.error()
            }
        }
    }
}

/// "AI 12% · Mixed 8% · Human 80%" over one split bar.
private struct EssayAiShares: View {
    let ai: Double
    let mixed: Double
    let human: Double
    let detector: MoreDetector

    var body: some View {
        let shares = [("AI", ai, Theme.danger), (detector.mixedLabel, mixed, Theme.amber), ("Human", human, Theme.success)]
        VStack(alignment: .leading, spacing: Theme.Spacing.xxs) {
            GeometryReader { geometry in
                HStack(spacing: 0) {
                    ForEach(shares, id: \.0) { share in
                        Rectangle().fill(share.2).frame(width: geometry.size.width * min(1, max(0, share.1)))
                    }
                }
            }
            .frame(height: 6)
            .background(Theme.fill)
            .clipShape(Capsule())
            .accessibilityHidden(true)
            FlowLayout(spacing: Theme.Spacing.sm) {
                ForEach(shares, id: \.0) { share in
                    HStack(spacing: Theme.Spacing.xxs) {
                        Circle().fill(share.2).frame(width: 6, height: 6)
                        Text("\(share.0) \(EssayAiCheckRules.percent(share.1))").font(.forgeSans(.footnote)).monospacedDigit().foregroundStyle(Theme.body)
                    }
                }
            }
            .accessibilityElement(children: .combine)
        }
    }
}

/// The passages the detector flagged. They aren't saved, so they're gone once the essay closes.
private struct EssayFlaggedSheet: View {
    let result: EssayScanResult
    let detector: MoreDetector
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(Array(result.flagged.enumerated()), id: \.offset) { _, passage in
                        Text(passage).font(.forgeDisplay(.body, weight: .regular)).foregroundStyle(Theme.ink).textSelection(.enabled)
                    }
                } footer: {
                    let more = result.flaggedCount - result.flagged.count
                    Text("\(more > 0 ? "\(more) more not shown. " : "")Forge doesn’t save these.")
                }
            }
            .forgeScreenBackground()
            .navigationTitle(EssayAiCheckRules.flaggedLabel(result.flaggedCount, detector))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
        .presentationDetents([.medium, .large])
    }
}
