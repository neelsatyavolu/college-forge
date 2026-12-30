import SwiftUI

/// Dual-enrollment courses with a unit-weighted college GPA, kept apart from the high school GPA.
/// Tap to edit, swipe to remove; each change saves right away (web: Profile.jsx CollegeCourses).
struct CollegeCoursesView: View {
    @Environment(WorkspaceStore.self) private var store
    @State private var editing: ProfileActivityEditTarget?
    @State private var error: APIError?

    var body: some View {
        let courses = store.workspace.profile.coursework.dualEnrollment ?? []
        ForgeList {
            Section {
                ForEach(Array(courses.enumerated()), id: \.offset) { index, course in
                    Button { editing = ProfileActivityEditTarget(index: index) } label: {
                        CollegeCourseRow(course: course)
                    }
                    .tint(Theme.ink)
                }
                .onDelete { offsets in
                    var next = courses
                    next.remove(atOffsets: offsets)
                    save(next)
                }
                Button("Add college course", systemImage: "plus") { editing = ProfileActivityEditTarget(index: nil) }
                    .disabled(courses.count >= ProfileTranscript.maxCollegeCourses)
            } header: {
                if !courses.isEmpty {
                    Text(ProfileTranscript.collegeSummary(courses)).font(.forge(.footnote, weight: .regular)).monospacedDigit()
                }
            } footer: { SectionNote {
                Text(courses.isEmpty
                     ? "Taking classes at a community college or university during high school (dual enrollment)? Add them here, or upload your college transcript and ask the copilot to read it."
                     : "Classes you took at a college during high school, as your college transcript shows them. Leave the grade blank while a class is in progress. These stay out of your high school GPA.")
            } }
        }
        .forgeBar("College courses")
        .navigationBarTitleDisplayMode(.inline)
        .forgeScreenBackground()
        .sheet(item: $editing) { target in
            let existing = target.index.flatMap { courses.indices.contains($0) ? courses[$0] : nil }
            // A new course starts at the college of the last one, as on the web.
            let blank = DualCourse(course: "", college: courses.last?.college ?? "")
            CollegeCourseSheet(initial: existing ?? blank, number: (target.index ?? courses.count) + 1) { course in
                var next = store.workspace.profile.coursework.dualEnrollment ?? []
                if let i = target.index, next.indices.contains(i) { next[i] = course } else { next.append(course) }
                try await store.saveCollegeCourses(next)
            }
        }
        .errorAlert($error, title: "Couldn't save")
    }

    private func save(_ next: [DualCourse]) {
        Task {
            do { try await store.saveCollegeCourses(next) }
            catch { self.error = APIError.wrap(error); Haptics.error() }
        }
    }
}

private struct CollegeCourseRow: View {
    let course: DualCourse

    var body: some View {
        let place = [course.college, course.term ?? ""].filter { !$0.isEmpty }.joined(separator: " · ")
        let grade = course.grade ?? ""
        let units = course.units ?? ""
        HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.sm) {
            VStack(alignment: .leading, spacing: 2) {
                Text(course.course).foregroundStyle(Theme.ink)
                if !place.isEmpty { Text(place).font(.forge(.footnote)).foregroundStyle(Theme.mute) }
            }
            Spacer()
            Text((grade.isEmpty ? "in progress" : grade) + (units.isEmpty ? "" : " · \(units) units"))
                .font(.forge(.subheadline, weight: .medium)).monospacedDigit()
                .foregroundStyle(grade.isEmpty ? Theme.mute : Theme.ink)
        }
        .accessibilityElement(children: .combine)
    }
}

/// Add or edit one college course.
struct CollegeCourseSheet: View {
    let initial: DualCourse
    let number: Int
    let onSave: (DualCourse) async throws -> Void

    @State private var course = DualCourse()
    @State private var loaded = false

    var body: some View {
        let error = ProfileTranscriptRules.collegeCourseError(course, number: number)
        ProfileEditSheet(title: initial.course.isEmpty ? "College course \(number)" : initial.course,
                         canSave: error == nil,
                         save: { try await onSave(ProfileTranscriptRules.cleaned(course)) }) {
            Section {
                ProfileLabeledField(label: "Course", text: $course.course, prompt: "MATH 1A Calculus")
                ProfileLabeledField(label: "College", text: $course.college, prompt: "Foothill College")
                ProfileLabeledField(label: "Term", text: optional(\.term), prompt: "Fall 2025")
                ProfileLabeledField(label: "Grade", text: optional(\.grade), prompt: "A, B+, P")
                ProfileLabeledField(label: "Units", text: optional(\.units), prompt: "5", keyboard: .decimalPad)
            } footer: { SectionNote {
                // Only the units message: a blank name just keeps Save off.
                if let error, error.contains("units") { Text(error).foregroundStyle(Theme.bad) }
            } }
        }
        .onAppear {
            guard !loaded else { return }
            course = initial
            loaded = true
        }
    }

    private func optional(_ key: WritableKeyPath<DualCourse, String?>) -> Binding<String> {
        Binding(get: { course[keyPath: key] ?? "" }, set: { course[keyPath: key] = $0 })
    }
}
