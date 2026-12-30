import SwiftUI

extension APIClient {
    /// DELETE /api/me: deletes the Forge account and all its Forge data. The server takes the account from the
    /// sign-in only. The body is the typed confirmation plus what this screen shows (email and the workspace's
    /// draftStorageKey); the server refuses with a 409 if they no longer match the signed-in account.
    func deleteAccount(email: String, draftStorageKey: String) async throws {
        let body = MoreDeleteAccountBody(confirm: MoreDeleteAccount.phrase, expect: .init(email: email, draftStorageKey: draftStorageKey))
        try await send(.json("DELETE", "/api/me", body))
    }
}

struct MoreDeleteAccountBody: Encodable, Sendable {
    struct Expect: Encodable, Sendable {
        let email: String
        let draftStorageKey: String
    }
    let confirm: String
    let expect: Expect
}

/// What the student types to confirm (the server checks the same word).
enum MoreDeleteAccount {
    static let phrase = "DELETE"

    static func isConfirmed(_ typed: String) -> Bool {
        typed.trimmingCharacters(in: .whitespacesAndNewlines) == phrase
    }

    /// After a deletion: this iPhone's own copies of the workspace's unsent work (essay recovery, the setup form).
    @MainActor
    static func forgetLocalCopies(draftStorageKey: String, defaults: UserDefaults = .standard, journalDirectory: URL? = nil) {
        guard !draftStorageKey.isEmpty else { return }
        EssayDraftJournal(key: draftStorageKey, directory: journalDirectory)?.write([:])
        SetupIntakeDraft.clear(draftStorageKey, defaults: defaults)
    }
}

/// The destructive row at the bottom of More (App Store guideline 5.1.1(v)).
struct MoreDeleteAccountSection: View {
    let chat: MoreChatModel
    @State private var showSheet = false

    var body: some View {
        Section {
            Button("Delete account", role: .destructive) { showSheet = true }.foregroundStyle(Theme.bad)
                .sheet(isPresented: $showSheet) { MoreDeleteAccountSheet(chat: chat) }
        } footer: { SectionNote {
            Text("Permanently deletes your Forge account and its data. Your Xanom sign-in stays.")
        } }
    }
}

/// Explains what goes, asks for DELETE, deletes, then signs out of this iPhone.
private struct MoreDeleteAccountSheet: View {
    let chat: MoreChatModel
    @Environment(SessionModel.self) private var session
    @Environment(WorkspaceStore.self) private var store
    @Environment(PushManager.self) private var push
    @Environment(\.dismiss) private var dismiss
    @State private var typed = ""
    @State private var deleting = false
    @State private var error: APIError?

    var body: some View {
        NavigationStack {
            ForgeList {
                Section {
                    Text("This permanently deletes your Forge account and everything in it: your profile, list, applications, essays, uploads, copilot chats, saved portal logins, share links, calendar feed, parent and counselor access, and notifications.")
                        .font(.subheadline)
                        .foregroundStyle(Theme.body)
                    Text("It can't be undone. Export a full backup from Share & export first if you might want anything back.")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(Theme.bad)
                }
                Section {
                    TextField(MoreDeleteAccount.phrase, text: $typed)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                        .disabled(deleting)
                        .accessibilityLabel("Type DELETE to confirm")
                } header: {
                    SectionTitle("Type DELETE to confirm")
                }
                Section {
                    Button(role: .destructive) { delete() } label: {
                        HStack {
                            Text("Delete my account").foregroundStyle(Theme.bad)
                            Spacer()
                            if deleting { ProgressView() }
                        }
                    }
                    .disabled(!MoreDeleteAccount.isConfirmed(typed) || deleting || shownEmail.isEmpty)
                } footer: { SectionNote {
                    if shownEmail.isEmpty {
                        Text("Go online and reopen More to delete your account.")
                    } else {
                        Text("Deletes \(shownEmail). Your Xanom sign-in account isn't deleted. Manage it at accounts.xanom.co.")
                    }
                } }
            }
            .background(Theme.canvas.ignoresSafeArea())
            .easesChanges()
            .forgeBar("Delete account")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ForgeBarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }.disabled(deleting)
                }
            }
            .interactiveDismissDisabled(deleting)
            .errorAlert($error)
        }
    }

    private var shownEmail: String { session.user?.email ?? "" }

    private func delete() {
        deleting = true
        let email = shownEmail
        let draftKey = store.workspace.draftStorageKey
        Task {
            // Finish every request that needs the sign-in first: once the account is gone the token stops working.
            if store.hasLoaded { await EssayDraftQueues.queue(for: store).flush() }
            await push.detach()
            do {
                try await store.api.deleteAccount(email: email, draftStorageKey: draftKey)
            } catch {
                await push.attach(api: store.api)
                self.error = APIError.wrap(error)
                Haptics.error()
                deleting = false
                return
            }
            Haptics.warning()
            MoreDeleteAccount.forgetLocalCopies(draftStorageKey: draftKey)
            chat.ai?.jar.clear()
            dismiss()
            await session.signOut()
        }
    }
}
