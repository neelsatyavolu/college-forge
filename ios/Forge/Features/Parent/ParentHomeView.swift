import SwiftUI

/// A parent's, counselor's or writing coach's home: the students they follow, each at the level the student chose. One student
/// opens straight away; more open on a roster sorted by who needs a look first, with what's due across all of
/// them in the next two weeks. RootView shows it instead of the tabs when `SessionModel.showsParentHome`.
struct ParentHomeView: View {
    @Environment(SessionModel.self) private var session
    @Environment(WorkspaceStore.self) private var store
    @Environment(\.scenePhase) private var scenePhase
    @State private var students: [ParentStudent]?
    @State private var error: APIError?
    @State private var confirmSignOut = false

    var body: some View {
        NavigationStack {
            content
                .navigationTitle(title)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { toolbar }
                .forgeScreenBackground()
        }
        .task { await load() }
        .onChange(of: scenePhase) { _, phase in
            guard phase == .active else { return }
            Task {
                await load()
                await session.refreshParent()
            }
        }
        .confirmationDialog("Sign out of Forge?", isPresented: $confirmSignOut, titleVisibility: .visible) {
            Button("Sign out", role: .destructive) { Task { await session.signOut() } }
        }
    }

    /// The board's name, as on the web: one role names it, mixed roles share one.
    private var title: String {
        let roles = Set((students ?? []).map(\.role))
        if roles == ["coach"] { return "Writing coach dashboard" }
        if roles == ["counselor"] { return "Counselor dashboard" }
        if roles.count <= 1 { return session.parent.counselor ? "Counselor dashboard" : "Parent dashboard" }
        return "Family & counselor dashboard"
    }

    @ViewBuilder private var content: some View {
        if let students {
            if students.count == 1, let only = students.first {
                ParentStudentView(student: only)
            } else if students.count > 1 {
                ParentRosterView(students: students)
                    .refreshable { await load() }
            } else {
                EmptyStateView(
                    systemImage: "person.2",
                    title: "No students yet",
                    message: "When a student invites you from Forge, open the link in the email to start following their applications.",
                    actionTitle: "Check again",
                    action: { Task { await load() } }
                )
            }
        } else if let error {
            ErrorStateView(error: error) { await load() }
        } else {
            LoadingView(label: "Loading…")
        }
    }

    @ToolbarContentBuilder private var toolbar: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            Menu {
                if let email = session.user?.email {
                    Text(email)
                }
                Button("Start my own applications", systemImage: "graduationcap") {
                    session.parentWantsOwnWorkspace = true
                    session.showParentDashboard = false
                    Task { await store.loadIfNeeded() }
                }
                Button("Sign out", systemImage: "rectangle.portrait.and.arrow.right", role: .destructive) {
                    confirmSignOut = true
                }
            } label: {
                Label("Account", systemImage: "person.crop.circle")
            }
        }
    }

    private func load() async {
        do {
            students = try await store.api.parentStudents()
            error = nil
        } catch {
            if students == nil { self.error = APIError.wrap(error) }
        }
    }
}
