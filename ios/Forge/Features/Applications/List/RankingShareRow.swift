import SwiftUI

/// Rows for "Share your list": a link anyone can open to see the student's schools and ranks, and nothing else.
struct RankingShareRow: View {
    @Environment(WorkspaceStore.self) private var store
    @State private var busy = false
    @State private var error: APIError?

    private var link: ShareMeta? { store.workspace.shares.first { $0.isActive && $0.scope == MoreShareScope.list.rawValue } }

    var body: some View {
        Group {
            if let link {
                ShareLink(item: store.config.shareURL(token: link.token, scope: link.scope)) {
                    Label("Send the link to your list", systemImage: "square.and.arrow.up")
                }
                Button("Stop sharing", systemImage: "xmark.circle", role: .destructive) { run("revoke-share", ["token": .string(link.token)]) }
                    .disabled(busy)
                    .errorAlert($error)
            } else {
                Button {
                    run("create-share", ["scope": .string(MoreShareScope.list.rawValue), "label": .string(MoreShareScope.list.defaultLabel)])
                } label: {
                    HStack {
                        Label("Share your list", systemImage: "square.and.arrow.up")
                        if busy { Spacer(); ProgressView() }
                    }
                }
                .disabled(busy)
                .errorAlert($error)
            }
        }
    }

    private func run(_ action: String, _ fields: [String: JSONValue]) {
        busy = true
        Task {
            do {
                _ = try await store.postAction(action, fields: fields)
                Haptics.success()
            } catch {
                self.error = APIError.wrap(error)
                Haptics.error()
            }
            busy = false
        }
    }
}
