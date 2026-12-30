import SwiftUI
import UIKit

/// The private forwarding address for portal setup emails, and the birthdate portals sometimes ask for.
struct ForwardEmailsSheet: View {
    @Environment(WorkspaceStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var inbox: InboxStatus?
    @State private var busy = false
    @State private var loadFailed = false
    @State private var copied = false
    @State private var confirmOff = false
    @State private var birthdate = Calendar.current.date(byAdding: .year, value: -17, to: .now) ?? .now
    @State private var error: APIError?
    @State private var master: MasterLoginStatus?

    var body: some View {
        NavigationStack {
            ForgeList {
                Section {
                    Text("After you apply, schools email you a link or PIN to set up your applicant portal. Forward that email to your private address and Forge sets up the portal with a strong password, saves the login and starts checking it.")
                        .font(.forge(.subheadline))
                        .foregroundStyle(Theme.body)
                }
                content
            }
            .forgeBar("Forward portal emails")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ForgeBarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
            .task {
                await run(.inbox())
                master = try? await store.api.masterLogin()
            }
            .confirmationDialog("Turn off forwarding?", isPresented: $confirmOff, titleVisibility: .visible) {
                Button("Turn off", role: .destructive) { Task { await run(.inbox(on: false)) } }
            } message: {
                Text("Emails sent to this address will stop reaching Forge.")
            }
            .errorAlert($error)
        }
    }

    @ViewBuilder private var content: some View {
        if let inbox, let address = inbox.address {
            Section(header: SectionTitle("Your forwarding address")) {
                Text(address).font(.forgeCode(.body)).foregroundStyle(Theme.ink).textSelection(.enabled)
                Button {
                    UIPasteboard.general.string = address
                    copied = true
                    Haptics.success()
                } label: {
                    Label(copied ? "Copied" : "Copy address", systemImage: copied ? "checkmark" : "doc.on.doc").contentTransition(.symbolEffect(.replace))
                }
                Button("New address") { Task { await run(.inbox(on: true, newAddress: true)) } }.buttonStyle(.forgeLink)
                Button("Turn off", role: .destructive) { confirmOff = true }.foregroundStyle(Theme.bad)
            }
            .disabled(busy)
            Section {
                DatePicker("Birthdate", selection: $birthdate, in: ...Date.now, displayedComponents: .date)
                Button("Save birthdate") { Task { await run(.inbox(on: true, birthdate: ForgeDates.iso(birthdate))) } }
                    .disabled(busy)
            } header: {
                SectionTitle("For portals that ask")
            } footer: { SectionNote {
                Text(inbox.birthdate ? "A birthdate is saved. Save again to replace it." : "Some portals ask for your birthdate during setup.")
            } }
            if master?.on == true {
                Section {
                    Toggle("Set new portals to my master password", isOn: Binding {
                        inbox.useMasterForNew
                    } set: { on in
                        Task { await run(.inbox(on: true, useMasterForNew: on)) }
                    })
                    .disabled(busy)
                } footer: { SectionNote {
                    Text("When a school's password rules allow it. Otherwise Forge makes a strong password, as it does now.")
                } }
            }
            if !inbox.recent.isEmpty {
                Section(header: SectionTitle("Recent forwarded emails")) {
                    ForEach(Array(inbox.recent.enumerated()), id: \.offset) { _, r in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(r.name).foregroundStyle(Theme.ink)
                            Text("\(r.stateLabel) · \(r.receivedDate.formatted(.relative(presentation: .named)))")
                                .font(.forge(.footnote)).foregroundStyle(Theme.mute)
                            if r.state != "verified", !r.reason.isEmpty {
                                Text(r.reason).font(.forge(.footnote)).foregroundStyle(Theme.body)
                            }
                        }
                    }
                }
            }
        } else if inbox != nil {
            Section {
                PrimaryButton(title: "Get my forwarding address", isLoading: busy) { Task { await run(.inbox(on: true)) } }
                    .forgeListControl()
            }
        } else if loadFailed {
            Section {
                Button("Try again") { Task { await run(.inbox()) } }.buttonStyle(.forgeLink)
            }
        } else {
            Section { HStack { Spacer(); ProgressView(); Spacer() } }
        }
    }

    private func run(_ action: ApplicationAction) async {
        busy = true
        loadFailed = false
        defer { busy = false }
        do {
            let response = try await store.perform(action)
            if let status = response.inbox {
                if status.address != inbox?.address { copied = false }
                inbox = status
            }
        } catch {
            if inbox == nil { loadFailed = true }
            self.error = APIError.wrap(error)
        }
    }
}
