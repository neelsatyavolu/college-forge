import SwiftUI

struct ShortlistBalanceSection: View {
    @Environment(WorkspaceStore.self) private var store
    @Environment(CollegesChancesModel.self) private var chances
    @State private var isSaving = false
    @State private var notice: String?
    @State private var error: APIError?
    @State private var lastResult: CollegesRebalanceResponse?
    /// A previewed balance, saved only by "Rebalance list".
    @State private var preview: CollegesRebalancePreview?
    @State private var busyText = "Saving change…"

    private var ambition: CollegesAmbition {
        store.workspace.onboarding.listPrefs.flatMap { CollegesAmbition(rawValue: $0.ambition) } ?? .balanced
    }

    private var warnings: [String] {
        let workspace = store.workspace
        let savedGaps = chances.metadata(for: workspace)?.listGaps
        let recentGaps = lastResult.flatMap {
            $0.data.draftStorageKey == workspace.draftStorageKey && $0.data.revision == workspace.revision ? $0.gaps : nil
        }
        return CollegesShortlist.balanceWarnings(workspace.colleges) +
            (savedGaps ?? recentGaps ?? []).compactMap { $0.message(for: workspace.colleges) }
    }

    var body: some View {
        Section {
            Text("More ambitious and Safer preview a new mix; nothing changes until you rebalance. Rebalancing swaps only the schools Forge picked for you. Schools you added and priority schools stay.")
                .font(.forge(.subheadline))
                .foregroundStyle(Theme.body)
                .listRowSeparator(.hidden)
            FlowLayout(spacing: Theme.Spacing.xs) {
                Button("More ambitious") { showPreview(up: true) }
                    .disabled(isSaving || shown.moreAmbitious == nil)
                Button("Safer") { showPreview(up: false) }
                    .disabled(isSaving || shown.safer == nil)
                Button("Rebalance list") { start(preview?.ambition) }
                    .buttonStyle(.forgeSmall)
                    .disabled(isSaving)
            }
            .buttonStyle(.forgeSmallQuiet)
            .listRowSeparator(.hidden)
            if let preview {
                Text(preview.summary).font(.forge(.footnote)).foregroundStyle(Theme.body)
                Button("Cancel preview", role: .cancel) { self.preview = nil }
                    .disabled(isSaving)
            }
            ForEach(warnings, id: \.self) { warning in
                Label(warning, systemImage: "exclamationmark.triangle")
                    .font(.forge(.footnote))
                    .foregroundStyle(Theme.warn)
                    .labelStyle(.inline)
            }
            if isSaving {
                ProgressView(busyText)
            } else if let error {
                Text(error.message).font(.forge(.footnote)).foregroundStyle(Theme.bad)
            } else if let notice {
                Text(notice).font(.forge(.footnote)).foregroundStyle(Theme.body)
            }
        } header: {
            SectionTitle("List balance: \(shown.label)\(preview == nil ? "" : " (preview)")")
        }
    }

    private var shown: CollegesAmbition { preview?.ambition ?? ambition }

    /// Shows what a rebalance at the next balance would add and remove; nothing is saved.
    private func showPreview(up: Bool) {
        guard !isSaving else { return }
        guard let next = CollegesAmbition.previewStep(saved: ambition, previewing: preview?.ambition, up: up) else {
            preview = nil
            return
        }
        isSaving = true
        busyText = "Previewing…"
        notice = nil
        error = nil
        let scope = store.workspace.draftStorageKey
        Task {
            defer { isSaving = false }
            do {
                let result = try await store.api.previewCollegeRebalance(next)
                guard store.workspace.draftStorageKey == scope else { return }
                preview = result
            } catch {
                guard store.workspace.draftStorageKey == scope else { return }
                self.error = APIError.wrap(error)
            }
        }
    }

    private func start(_ next: CollegesAmbition?) {
        guard !isSaving else { return }
        isSaving = true
        busyText = "Saving change…"
        notice = nil
        error = nil
        let scope = store.workspace.draftStorageKey
        Task {
            defer { isSaving = false }
            do {
                if let next {
                    _ = try await store.api.patchCollegeWorkspace(["listPrefs": ["ambition": .string(next.rawValue)]])
                    guard store.workspace.draftStorageKey == scope else { return }
                }
                let result = try await store.api.rebalanceCollegeList()
                guard result.data.draftStorageKey == scope, store.workspace.draftStorageKey == scope else { return }
                lastResult = result
                preview = nil
                notice = result.summary(shiftedTo: next)
                Haptics.success()
            } catch {
                guard store.workspace.draftStorageKey == scope else { return }
                self.error = APIError.wrap(error)
                Haptics.error()
            }
            // A successful preference shift persists even if the subsequent rebalance fails.
            await store.refresh()
        }
    }
}
