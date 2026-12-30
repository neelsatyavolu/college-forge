import SwiftUI

/// High school classes by year, with the unweighted GPA Forge works out from their grades and the school's
/// GPA method. Tap a class to edit it, swipe to remove; each change saves right away (web: Profile.jsx Transcript).
struct TranscriptView: View {
    @Environment(WorkspaceStore.self) private var store
    @State private var editing: ProfileActivityEditTarget?
    @State private var error: APIError?

    var body: some View {
        let coursework = store.workspace.profile.coursework
        let classes = coursework.transcript ?? []
        let method = ProfileTranscript.method(coursework.gpaMethod)
        ForgeList {
            Section {
                Picker("How your school's GPA counts + and −", selection: methodBinding(classes: classes, method: method)) {
                    ForEach(ProfileTranscript.methods, id: \.value) { Text($0.label).tag($0.value) }
                }
                .pickerStyle(.inline)
                .labelsHidden()
            } header: {
                SectionTitle("How your school's GPA counts + and −")
            } footer: { SectionNote {
                Text(classes.isEmpty
                     ? "Add your high school classes and grades, or upload your transcript and ask the copilot to read it. The copilot and your chance estimates use them."
                     : ProfileTranscript.summary(classes, method: method))
                    .font(.forge(.footnote, weight: .regular)).monospacedDigit()
            } }
            ForEach(ProfileTranscript.years, id: \.self) { year in
                let rows = classes.indices.filter { classes[$0].year == year }
                if !rows.isEmpty {
                    Section {
                        ForEach(rows, id: \.self) { index in
                            Button { editing = ProfileActivityEditTarget(index: index) } label: {
                                TranscriptClassRow(item: classes[index])
                            }
                            .tint(Theme.ink)
                        }
                        .onDelete { offsets in
                            let remove = Set(offsets.map { rows[$0] })
                            save(classes.indices.filter { !remove.contains($0) }.map { classes[$0] }, method: method)
                        }
                    } header: {
                        HStack {
                            SectionTitle(ProfileTranscript.yearLabel(year))
                            Spacer()
                            if let gpa = ProfileTranscript.gpa(classes.filter { $0.year == year }, method: method) {
                                Text(gpa).font(.forge(.footnote, weight: .medium)).monospacedDigit()
                            }
                        }
                    }
                }
            }
            Section {
                Button("Add class", systemImage: "plus") { editing = ProfileActivityEditTarget(index: nil) }
                    .disabled(classes.count >= ProfileTranscript.maxClasses)
            } footer: { SectionNote {
                Text("Every high school class with its grade, as your transcript shows it. Use one row per class per term when your school grades by semester. Leave the grade blank while a class is in progress.")
            } }
        }
        .forgeBar("Transcript")
        .navigationBarTitleDisplayMode(.inline)
        .forgeScreenBackground()
        .sheet(item: $editing) { target in
            let existing = target.index.flatMap { classes.indices.contains($0) ? classes[$0] : nil }
            // A new class starts in the year of the last one, as on the web.
            let blank = TranscriptClass(course: "", year: classes.last?.year ?? "9")
            TranscriptClassSheet(initial: existing ?? blank, number: (target.index ?? classes.count) + 1) { item in
                var next = store.workspace.profile.coursework.transcript ?? []
                if let i = target.index, next.indices.contains(i) { next[i] = item } else { next.append(item) }
                try await store.saveTranscript(next, method: ProfileTranscript.method(store.workspace.profile.coursework.gpaMethod))
            }
        }
        .errorAlert($error, title: "Couldn't save")
    }

    private func methodBinding(classes: [TranscriptClass], method: String) -> Binding<String> {
        Binding(get: { method }, set: { value in
            guard value != method else { return }
            save(classes, method: value)
        })
    }

    private func save(_ next: [TranscriptClass], method: String) {
        Task {
            do { try await store.saveTranscript(next, method: method) }
            catch { self.error = APIError.wrap(error); Haptics.error() }
        }
    }
}

/// "AP Calculus BC · Fall" on the left, the grade (or "in progress") on the right.
private struct TranscriptClassRow: View {
    let item: TranscriptClass

    var body: some View {
        let detail = [ProfileTranscript.tag(for: item), item.term].compactMap { $0 }.filter { !$0.isEmpty }
        HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.sm) {
            VStack(alignment: .leading, spacing: 2) {
                Text(item.course).foregroundStyle(Theme.ink)
                if !detail.isEmpty {
                    Text(detail.joined(separator: " · ")).font(.forge(.footnote)).foregroundStyle(Theme.mute)
                }
            }
            Spacer()
            let grade = item.grade ?? ""
            Text(grade.isEmpty ? "in progress" : grade)
                .font(.forge(.subheadline, weight: .medium)).monospacedDigit()
                .foregroundStyle(grade.isEmpty ? Theme.mute : Theme.ink)
        }
        .accessibilityElement(children: .combine)
    }
}

/// Add or edit one transcript class.
struct TranscriptClassSheet: View {
    let initial: TranscriptClass
    let number: Int
    let onSave: (TranscriptClass) async throws -> Void

    @State private var item = TranscriptClass()
    @State private var loaded = false

    var body: some View {
        ProfileEditSheet(title: initial.course.isEmpty ? "Class \(number)" : initial.course,
                         canSave: !item.course.profileTrimmed.isEmpty,
                         save: { try await onSave(ProfileTranscriptRules.cleaned(item)) }) {
            Section {
                ProfileLabeledField(label: "Class", text: $item.course, prompt: "AP Calculus BC")
                Picker("Year", selection: $item.year) {
                    ForEach(ProfileTranscript.years, id: \.self) { Text(ProfileTranscript.yearLabel($0)).tag($0) }
                }
                Picker("Level", selection: Binding(get: { item.level ?? "regular" }, set: { item.level = $0 })) {
                    ForEach(ProfileTranscript.levels, id: \.value) { Text($0.label).tag($0.value) }
                }
                ProfileLabeledField(label: "Term", text: optional(\.term), prompt: "Fall, Semester 1")
                ProfileLabeledField(label: "Grade", text: optional(\.grade), prompt: "A-, 93")
            } footer: { SectionNote {
                Text("Leave the grade blank while a class is in progress.")
            } }
        }
        .onAppear {
            guard !loaded else { return }
            item = initial
            if !ProfileTranscript.years.contains(item.year) { item.year = "9" }
            if !ProfileTranscript.levels.contains(where: { $0.value == item.level }) { item.level = "regular" }
            loaded = true
        }
    }

    private func optional(_ key: WritableKeyPath<TranscriptClass, String?>) -> Binding<String> {
        Binding(get: { item[keyPath: key] ?? "" }, set: { item[keyPath: key] = $0 })
    }
}
