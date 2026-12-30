import SwiftUI

/// Past Copilot conversations, newest first. Opening one carries on from where it stopped.
struct MoreChatHistorySheet: View {
    @Bindable var model: MoreChatModel
    @Environment(\.dismiss) private var dismiss
    @State private var pendingDelete: MoreChatSummary?

    var body: some View {
        NavigationStack {
            ForgeList {
                if let message = model.historyError {
                    Section {
                        ErrorBanner(message: message, retry: { Task { await model.loadHistory() } })
                            .forgeListControl()
                    }
                }
                content
            }
            .forgeScreenBackground()
            .refreshable { await model.loadHistory() }
            .forgeBar("Past chats")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ForgeBarItem(placement: .cancellationAction) { Button("Done") { dismiss() } }
                ForgeBarItem(placement: .primaryAction) {
                    Button("New chat", systemImage: "square.and.pencil") {
                        model.clear()
                        dismiss()
                    }
                    .disabled(model.isSending)
                }
            }
            .confirmationDialog(
                "Delete “\(pendingDelete?.title ?? "")”?",
                isPresented: Binding(get: { pendingDelete != nil }, set: { if !$0 { pendingDelete = nil } }),
                titleVisibility: .visible,
                presenting: pendingDelete
            ) { chat in
                Button("Delete chat", role: .destructive) {
                    Task { await model.deleteChat(chat.id); Haptics.success() }
                }
            } message: { _ in
                Text("Changes the copilot already saved to your hub stay.")
            }
        }
        .task { await model.loadHistory() }
    }

    @ViewBuilder private var content: some View {
        if let history = model.history {
            if history.isEmpty {
                Section {
                    Text("No saved chats yet. Each conversation is saved here after the Copilot replies.")
                        .font(.forge(.subheadline))
                        .foregroundStyle(Theme.mute)
                }
            } else {
                Section {
                    ForEach(history) { chat in
                        row(chat)
                    }
                }
            }
        } else if model.isLoadingHistory {
            Section { LoadingView(label: "Loading…").frame(maxWidth: .infinity) }
                .forgeListControl()
        }
    }

    private func row(_ chat: MoreChatSummary) -> some View {
        Button {
            Task { if await model.openChat(chat.id) { dismiss() } }
        } label: {
            VStack(alignment: .leading, spacing: 2) {
                Text(chat.title).font(.forge(.body)).foregroundStyle(Theme.ink).lineLimit(2)
                Text(MoreChatHistory.meta(chat, isCurrent: chat.id == model.chatID))
                    .font(.forge(.footnote))
                    .monospacedDigit()
                    .foregroundStyle(Theme.mute)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(model.isSending)
        .swipeActions {
            Button("Delete", systemImage: "trash") { pendingDelete = chat }
                .tint(Theme.bad)
                .disabled(model.isSending)
        }
        .contextMenu {
            Button("Delete", systemImage: "trash", role: .destructive) { pendingDelete = chat }
        }
        .accessibilityHint(chat.id == model.chatID ? "Open now" : "Opens this chat")
    }
}

#Preview {
    MoreChatHistorySheet(model: MoreChatModel()).previewEnvironment()
}
