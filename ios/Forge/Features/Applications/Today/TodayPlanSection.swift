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
                    Text("No tasks due today.").foregroundStyle(Theme.mute)
                    Button("Check your writing plan") { open(.timeline(.week)) }.buttonStyle(.forgeLink)
                }
                .font(.forge(.subheadline))
            }
            addRow
            if !error.isEmpty {
                Text(error).font(.forge(.footnote)).foregroundStyle(Theme.bad)
            }
        } header: {
            HStack(alignment: .firstTextBaseline) {
                SectionHeader(title: "Today’s plan")
                if !tasks.isEmpty {
                    Text("\(tasks.filter(\.done).count) of \(tasks.count) done")
                        .font(.forge(.footnote)).monospacedDigit()
                        .foregroundStyle(Theme.mute)
                        .rolls(tasks.filter(\.done).count)
                }
            }
        }
    }

    @ViewBuilder private var addRow: some View {
        if adding {
            TodayAddTaskForm(schools: plan.active.compactMap { store.application(id: $0) }, busy: busy,
                             add: add, cancel: { withMotion { adding = false }; error = "" })
        } else if !plan.active.isEmpty {
            Button { withMotion { adding = true } } label: { Label("Add task", systemImage: "plus") }
                .font(.forge(.subheadline))
                .buttonStyle(.forgeAction)
        } else {
            Button { open(.applications) } label: { Label("Add a school", systemImage: "plus") }
                .font(.forge(.subheadline))
                .buttonStyle(.forgeAction)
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
        HStack(alignment: .top, spacing: Theme.Spacing.sm) {
            Button(action: toggle) { TickMark(isOn: task.done) }
                .buttonStyle(.plain)
                .disabled(busy)
                .accessibilityLabel("Complete \(task.title) for \(task.school ?? "")")
                .accessibilityAddTraits(task.done ? .isSelected : [])
            ViewThatFits(in: .horizontal) {
                HStack(spacing: Theme.Spacing.sm) {
                    // Side by side only when the title fits on one line.
                    what(lineLimit: 1).fixedSize()
                    Spacer(minLength: 0)
                    actionButton
                }
                VStack(alignment: .leading, spacing: 10) {
                    what(lineLimit: nil).frame(maxWidth: .infinity, alignment: .leading)
                    actionButton
                }
            }
        }
        .motion(value: task.done)
    }

    private func what(lineLimit: Int?) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(task.title)
                .font(.forge(.body, weight: .medium))
                .lineLimit(lineLimit)
                .highlighted(primary)
                .foregroundStyle(task.done ? Theme.mute : Theme.ink)
                .strikethrough(task.done, color: Theme.lineStrong)
            if let school = task.school, !school.isEmpty {
                HStack(spacing: 6) {
                    if task.appID != nil { SchoolLogo(name: school, path: logo, config: store.config, size: 16) }
                    Text(school).font(.forge(.footnote)).foregroundStyle(Theme.mute).lineLimit(lineLimit)
                }
            }
        }
    }

    @ViewBuilder private var actionButton: some View {
        if let action = task.action {
            let button = Button(action, action: open).accessibilityLabel("\(action) · \(task.title)")
            if primary { button.buttonStyle(.forgeSmall) } else { button.buttonStyle(.forgeSmallQuiet) }
        }
    }
}

/// The round check-off: an outline that fills with ink and draws its check.
struct TickMark: View {
    let isOn: Bool

    var body: some View {
        Circle()
            .strokeBorder(isOn ? Theme.ink : Theme.lineStrong, lineWidth: 1.5)
            .background { Circle().fill(isOn ? Theme.ink : .clear) }
            .frame(width: 22, height: 22)
            .overlay {
                CheckStroke()
                    .trim(from: 0, to: isOn ? 1 : 0)
                    .stroke(Theme.onPrimary, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                    .frame(width: 10, height: 8)
            }
            .motion(value: isOn)
            .contentShape(Rectangle().inset(by: -11))
    }
}

private struct CheckStroke: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: rect.midY))
        path.addLine(to: CGPoint(x: rect.width * 0.38, y: rect.maxY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        return path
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
                .forgeField()
            Picker("School", selection: $schoolID) {
                ForEach(schools) { Text($0.name).tag($0.id) }
            }
            HStack {
                Button("Add task", action: submit).buttonStyle(.forgeSmall)
                Button("Cancel", action: cancel).buttonStyle(.forgeSmallQuiet)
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
