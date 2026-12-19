import SwiftUI

/// One chat message. Replies render Markdown (bold, italics, links, lists and tables) and can be selected or copied.
struct MoreChatBubble: View {
    let message: MoreChatMessage
    @Environment(WorkspaceStore.self) private var store

    private var isUser: Bool { message.role == .user }

    var body: some View {
        HStack {
            if isUser { Spacer(minLength: 48) }
            content
                .font(.forgeSans(.body))
                .foregroundStyle(isUser ? Theme.canvas : Theme.ink)
                .tint(isUser ? Theme.canvas : Theme.accent)
                .textSelection(.enabled)
                .padding(.horizontal, Theme.Spacing.sm)
                .padding(.vertical, 10)
                .background(background, in: shape)
                .overlay { if !isUser { shape.strokeBorder(Theme.hairline, lineWidth: 0.5) } }
                .contextMenu {
                    Button("Copy", systemImage: "doc.on.doc") { UIPasteboard.general.string = message.content }
                }
            if !isUser { Spacer(minLength: 32) }
        }
        .accessibilityLabel("\(isUser ? "You" : "Copilot"): \(message.content)")
    }

    private var shape: some InsettableShape {
        RoundedRectangle(cornerRadius: Theme.Radius.large, style: .continuous)
    }

    private var background: Color { isUser ? Theme.accent : Theme.card }

    /// The student's own words stay plain text; replies are laid out from their Markdown.
    @ViewBuilder private var content: some View {
        if isUser {
            Text(message.content)
        } else {
            MoreChatRichText(blocks: MoreChatMarkdown.blocks(message.content), baseURL: store.config.baseURL)
        }
    }
}

#Preview {
    VStack(spacing: 12) {
        MoreChatBubble(message: .init(role: .user, content: "Which of my schools has the earliest deadline?"))
        MoreChatBubble(message: .init(role: .assistant, content: "**Rice** is first: Early Decision closes Nov 1."))
    }
    .padding()
    .previewEnvironment()
}
