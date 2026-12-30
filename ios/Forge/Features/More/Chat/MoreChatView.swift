import SwiftUI

/// The copilot: a chat that can read and update the whole hub.
struct MoreChatView: View {
    @Environment(WorkspaceStore.self) private var store
    @Environment(Router.self) private var router
    @Bindable var model: MoreChatModel
    @State private var showHistory = false

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: Theme.Spacing.sm) {
                    if let statusError = model.statusError {
                        ErrorBanner(message: statusError, retry: { Task { await model.loadStatus() } })
                    }
                    if model.status != nil && !model.canSend {
                        MoreChatConnectCard(label: model.headerLabel) { router.morePath.append(MoreRoute.providers) }
                    }
                    if model.messages.isEmpty && !model.isSending {
                        MoreChatIntro(workspace: store.workspace, enabled: model.canSend) { send($0) }
                    }
                    ForEach(model.messages) { message in
                        if !(message.role == .assistant && message.content.isEmpty) {
                            MoreChatBubble(message: message)
                        }
                    }
                    if model.isSending {
                        MoreChatProgress(text: model.progress)
                    }
                    Color.clear.frame(height: 1).id(bottomID)
                }
                .padding(.horizontal, Theme.Spacing.gutter).padding(.vertical, Theme.Spacing.md)
            }
            .scrollDismissesKeyboard(.interactively)
            .defaultScrollAnchor(model.messages.isEmpty ? .top : .bottom)
            .onChange(of: model.messages.last?.content) { proxy.scrollTo(bottomID, anchor: .bottom) }
            .onChange(of: model.isSending) { proxy.scrollTo(bottomID, anchor: .bottom) }
        }
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 0) {
                if let note = model.saveNote, model.error == nil {
                    Text(note)
                        .font(.forge(.footnote))
                        .foregroundStyle(Theme.mute)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, Theme.Spacing.gutter)
                        .padding(.vertical, Theme.Spacing.xs)
                        .background(Theme.canvas)
                }
                MoreChatComposer(model: model) { send(nil) }
            }
        }
        .forgeBar("Copilot")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ForgeBarItem(placement: .principal) {
                VStack(spacing: 0) {
                    Text("Copilot").font(.forge(.headline, weight: .semibold))
                    Text(model.headerLabel).font(.forge(.caption)).foregroundStyle(model.canSend ? Theme.mute : Theme.warn)
                }
                .accessibilityElement(children: .combine)
            }
            ForgeBarItem(placement: .topBarTrailing) {
                Button("History", systemImage: "clock.arrow.circlepath") { showHistory = true }
                Button("New chat", systemImage: "square.and.pencil") { model.clear() }
                    .disabled(model.messages.isEmpty || model.isSending)
            }
        }
        .sheet(isPresented: $showHistory) {
            MoreChatHistorySheet(model: model)
                .presentationDetents([.medium, .large])
        }
        .background(Theme.canvas.ignoresSafeArea())
        .easesChanges()
        .task { await model.loadStatus() }
    }

    private let bottomID = "chat-bottom"

    private func send(_ text: String?) {
        Haptics.tap()
        model.send(text) {
            await store.refresh()
            if model.error == nil { Haptics.success() } else { Haptics.error() }
        }
    }
}

/// Intro line and starter prompts on an empty chat.
private struct MoreChatIntro: View {
    let workspace: Workspace
    let enabled: Bool
    let send: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.md) {
            HStack(alignment: .top, spacing: Theme.Spacing.sm) {
                ForgeMark(size: 28)
                Text(MoreChatSuggestions.intro(for: workspace))
                    .font(.forge(.body))
                    .foregroundStyle(Theme.body)
            }
            VStack(alignment: .leading, spacing: 0) {
                SectionTitle("Try asking").padding(.top, Theme.Spacing.sm).padding(.bottom, Theme.Spacing.xxs)
                ForEach(MoreChatSuggestions.prompts(for: workspace), id: \.self) { prompt in
                    Button { send(prompt) } label: {
                        Text(prompt)
                            .font(.forge(.subheadline, weight: .medium))
                            .foregroundStyle(enabled ? Theme.ink : Theme.mute)
                            .multilineTextAlignment(.leading)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.vertical, Theme.Spacing.sm)
                            .overlay(alignment: .bottom) { Theme.line.frame(height: 1) }
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .disabled(!enabled)
                }
            }
        }
        .padding(.bottom, Theme.Spacing.sm)
    }
}

/// Shown when the chosen provider isn't connected.
private struct MoreChatConnectCard: View {
    let label: String
    let open: () -> Void

    var body: some View {
        Card {
            Text("Connect an AI to start").font(.forge(.headline, weight: .semibold)).foregroundStyle(Theme.ink)
            Text("The copilot runs on your own Grok or ChatGPT account. The rest of Forge works without AI.")
                .font(.forge(.subheadline))
                .foregroundStyle(Theme.mute)
            Button("Set up AI providers", action: open)
                .buttonStyle(.forgePrimary)
                .fixedSize()
        }
        .accessibilityHint("Currently \(label)")
    }
}

/// A typing indicator with the current progress line.
private struct MoreChatProgress: View {
    let text: String

    var body: some View {
        HStack(spacing: Theme.Spacing.xs) {
            ProgressView().controlSize(.small)
            Text(text.isEmpty ? "Working…" : text)
                .font(.forge(.footnote))
                .foregroundStyle(Theme.mute)
                .contentTransition(.opacity)
                .motion(value: text)
        }
        .accessibilityElement(children: .combine)
    }
}

#Preview {
    NavigationStack { MoreChatView(model: MoreChatModel()) }.previewEnvironment()
}
