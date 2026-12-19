import SwiftUI

/// "Today’s plan": the writing step and to-dos for today, each with a check-off and a link to its work.
/// Mirrors `DayPlan` in public/hub/Today.jsx: writing steps save to the planner, follow-ups to the tracker.
struct TodayPlanSection: View {
    let plan: TodayPlan
    let today: String
    let open: (TodayDestination) -> Void
    @Environment(WorkspaceStore.self) private var store
    @State private var adding = false
    @State private var busy = false
    @State private var error = ""
    /// The tracker drops checked follow-ups; keep them here so a mistaken tick can be undone.
    @State private var completed: [TodayItem] = []

    private var tasks: [TodayItem] {
        plan.tasks + completed.filter { done in !plan.tasks.contains { $0.key == done.key } }
    }

    var body: some View {
        let tasks = tasks
        let first = tasks.first { !$0.done }?.key
        Section {
            ForEach(tasks) { task in
                TodayTaskRow(task: task, primary: task.key == first, busy: busy,
                             logo: task.appID.flatMap { store.application(id: $0)?.logo },
                             toggle: { toggle(task) }, open: { open(task.destination) })
            }
            if tasks.isEmpty {
                HStack(spacing: Theme.Spacing.xxs) {
                    Text("No tasks due today.").foregroundStyle(Theme.muted)
                    Button("Check your writing plan") { open(.timeline(.week)) }.tint(Theme.accent)
                }
                .font(.forgeSans(.subheadline))
            }
            addRow
            if !error.isEmpty {
                Text(error).font(.forgeSans(.footnote)).foregroundStyle(Theme.danger)
            }
        } header: {
            HStack(alignment: .firstTextBaseline) {
                SectionHeader(title: "Today’s plan")
                Text("\(tasks.filter(\.done).count) of \(tasks.count) done")
                    .font(.forgeNumber(.footnote))
                    .foregroundStyle(Theme.muted)
                    .textCase(nil)
            }
        }
    }

    @ViewBuilder private var addRow: some View {
        if adding {
            TodayAddTaskForm(schools: plan.active.compactMap { store.application(id: $0) }, busy: busy,
                             add: add, cancel: { adding = false; error = "" })
        } else if !plan.active.isEmpty {
            Button { adding = true } label: { Label("Add task", systemImage: "plus") }
                .font(.forgeSans(.subheadline).weight(.medium))
                .tint(Theme.accent)
        } else {
            Button { open(.applications) } label: { Label("Add a school", systemImage: "plus") }
                .font(.forgeSans(.subheadline).weight(.medium))
                .tint(Theme.accent)
        }
    }

    private func save(_ action: @escaping @MainActor () async throws -> Void) {
        busy = true
        error = ""
        Task {
            do { try await action(); Haptics.success() }
            catch { self.error = "Couldn’t save this task. Please try again."; Haptics.error() }
            busy = false
        }
    }

    private func toggle(_ task: TodayItem) {
        let done = !task.done
        save {
            if let followUpID = task.followUpID, let appID = task.appID {
                try await store.setFollowUp(followUpID, done: done, inApplication: appID)
                if done {
                    var checked = task
                    checked.done = true
                    completed.append(checked)
                } else {
                    completed.removeAll { $0.key == task.key }
                }
            } else {
                try await store.togglePlannerTask(task.key, done: done)
            }
        }
    }

    private func add(text: String, schoolID: String) {
        let text = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { error = "Enter a task."; return }
        save {
            try await store.perform(.followUpAdd(id: schoolID, text: text, due: today))
            adding = false
        }
    }
}

/// One task: tick, title and school, and the button to its work (the first open task's button is filled).
private struct TodayTaskRow: View {
    let task: TodayItem
    let primary: Bool
    let busy: Bool
    let logo: String?
    let toggle: () -> Void
    let open: () -> Void
    @Environment(WorkspaceStore.self) private var store

    var body: some View {
        HStack(alignment: .center, spacing: Theme.Spacing.sm) {
            Button(action: toggle) {
                Image(systemName: task.done ? "checkmark.circle.fill" : "circle")
                    .font(.forgeSans(.title2))
                    .foregroundStyle(task.done ? Theme.accent : Theme.mutedSoft)
            }
            .buttonStyle(.plain)
            .disabled(busy)
            .accessibilityLabel("Complete \(task.title) for \(task.school ?? "")")
            .accessibilityAddTraits(task.done ? .isSelected : [])
            VStack(alignment: .leading, spacing: 2) {
                Text(task.title)
                    .font(.forgeSans(.body).weight(.medium))
                    .foregroundStyle(task.done ? Theme.muted : Theme.ink)
                    .strikethrough(task.done)
                HStack(spacing: Theme.Spacing.xxs) {
                    if task.appID != nil, let school = task.school {
                        SchoolLogo(name: school, path: logo, config: store.config, size: 16)
                    }
                    Text(task.school ?? "").font(.forgeSans(.footnote)).foregroundStyle(Theme.muted)
                }
            }
            Spacer(minLength: Theme.Spacing.xs)
            if let action = task.action {
                actionButton(action)
            }
        }
        .padding(.vertical, 2)
    }

    @ViewBuilder private func actionButton(_ action: String) -> some View {
        let button = Button(action: open) { Text(action).font(.forgeSans(.footnote).weight(.semibold)) }
            .accessibilityLabel("\(action) · \(task.title)")
        if primary {
            button.buttonStyle(.borderedProminent).tint(Theme.accent)
        } else {
            button.buttonStyle(.bordered).tint(Theme.accent)
        }
    }
}

/// "What needs to happen?" and which school it's for.
private struct TodayAddTaskForm: View {
    let schools: [TrackedApplication]
    let busy: Bool
    let add: (String, String) -> Void
    let cancel: () -> Void
    @State private var text = ""
    @State private var schoolID = ""
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.sm) {
            TextField("What needs to happen?", text: $text)
                .focused($focused)
                .submitLabel(.done)
                .onSubmit(submit)
                .onChange(of: text) { _, value in if value.count > 300 { text = String(value.prefix(300)) } }
                .accessibilityLabel("Task")
            Picker("School", selection: $schoolID) {
                ForEach(schools) { Text($0.name).tag($0.id) }
            }
            HStack {
                Button("Add task", action: submit).buttonStyle(.borderedProminent).tint(Theme.accent)
                Button("Cancel", action: cancel).buttonStyle(.bordered)
            }
            .disabled(busy)
        }
        .onAppear {
            focused = true
            if schoolID.isEmpty { schoolID = schools.first?.id ?? "" }
        }
    }

    private func submit() { add(text, schoolID) }
}
