import Foundation

/// Transcript and college-course writes, like the web's Transcript and College courses editors
/// (public/hub/Profile.jsx checkDraft and sectionPatch). Each sends the whole list, which replaces the saved one.
extension WorkspaceStore {
    func saveTranscript(_ classes: [TranscriptClass], method: String) async throws {
        if let error = ProfileTranscriptRules.transcriptError(classes) { throw APIError.server(status: 400, message: error) }
        var coursework = workspace.profile.coursework
        coursework.transcript = classes.map(ProfileTranscriptRules.cleaned)
        coursework.gpaMethod = ProfileTranscript.method(method)
        try await saveFullCoursework(coursework)
    }

    func saveCollegeCourses(_ courses: [DualCourse]) async throws {
        if let error = ProfileTranscriptRules.collegeError(courses) { throw APIError.server(status: 400, message: error) }
        var coursework = workspace.profile.coursework
        coursework.dualEnrollment = courses.map(ProfileTranscriptRules.cleaned)
        try await saveFullCoursework(coursework)
    }

    /// The server merges coursework per key; the three course-name lists go along unchanged so they aren't cleared.
    private func saveFullCoursework(_ coursework: Coursework) async throws {
        try await patch(.with { $0.profile = .init(coursework: coursework) }) { $0.profile.coursework = coursework }
    }
}

/// Checks and clean-up in the web's wording.
enum ProfileTranscriptRules {
    static func transcriptError(_ classes: [TranscriptClass]) -> String? {
        if classes.count > ProfileTranscript.maxClasses { return "Keep the transcript to \(ProfileTranscript.maxClasses) classes." }
        for (i, c) in classes.enumerated() {
            if c.course.profileTrimmed.isEmpty { return "Give class \(i + 1) a name, or remove it." }
            if !ProfileTranscript.years.contains(c.year) { return "Each class needs a school year from 9 to 12." }
        }
        return nil
    }

    static func collegeError(_ courses: [DualCourse]) -> String? {
        if courses.count > ProfileTranscript.maxCollegeCourses {
            return "Keep the college course list to \(ProfileTranscript.maxCollegeCourses) courses."
        }
        for (i, c) in courses.enumerated() {
            if let error = collegeCourseError(c, number: i + 1) { return error }
        }
        return nil
    }

    static func collegeCourseError(_ c: DualCourse, number: Int) -> String? {
        if c.course.profileTrimmed.isEmpty || c.college.profileTrimmed.isEmpty {
            return "College course \(number) needs a course name and the college, or remove it."
        }
        let units = (c.units ?? "").profileTrimmed
        if !units.isEmpty && units.range(of: #"^\d{1,2}(\.\d{1,2})?$"#, options: .regularExpression) == nil {
            return "College course \(number): units must be a number, like 4 or 4.5."
        }
        return nil
    }

    /// Trimmed, blanks left out, and "regular" (the default level) not sent.
    static func cleaned(_ c: TranscriptClass) -> TranscriptClass {
        let level = optional(c.level)
        return TranscriptClass(course: c.course.profileTrimmed, year: c.year.profileTrimmed, term: optional(c.term),
                               level: level == "regular" ? nil : level, grade: optional(c.grade))
    }

    static func cleaned(_ c: DualCourse) -> DualCourse {
        DualCourse(course: c.course.profileTrimmed, college: c.college.profileTrimmed, term: optional(c.term),
                   grade: optional(c.grade), units: optional(c.units))
    }

    private static func optional(_ s: String?) -> String? {
        let t = (s ?? "").profileTrimmed
        return t.isEmpty ? nil : t
    }
}
