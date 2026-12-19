import Foundation
import Testing
@testable import Forge

/// Mirrors tests/hs-transcript.test.cjs (and lib/dual-enrollment.ts) so the iOS GPA math matches the web.
@Suite("Transcript and college-course GPA")
struct ProfileTranscriptTests {
    // The same synthetic student as the JS tests.
    private let classes = [
        TranscriptClass(course: "Algebra 2 Honors", year: "9", level: "honors", grade: "B+"),
        TranscriptClass(course: "English 9", year: "9", grade: "A"),
        TranscriptClass(course: "AP Computer Science A", year: "10", level: "ap", grade: "A"),
        TranscriptClass(course: "Chemistry", year: "10", grade: "B"),
        TranscriptClass(course: "AP Calculus BC", year: "11", term: "Fall", level: "ap", grade: "A-"),
        TranscriptClass(course: "PE", year: "11", grade: "P"),
        TranscriptClass(course: "AP Physics C", year: "12", level: "ap"),
    ]

    @Test func gradePointsReadsLettersAndHundredPointGrades() {
        #expect(ProfileTranscript.gradePoints("A+") == 4)
        #expect(ProfileTranscript.gradePoints("b-") == 2.7)
        #expect(ProfileTranscript.gradePoints("94") == 4)
        #expect(ProfileTranscript.gradePoints("88") == 3.3)
        #expect(ProfileTranscript.gradePoints("P") == nil)
        #expect(ProfileTranscript.gradePoints(nil) == nil)
        #expect(ProfileTranscript.gradePoints("105") == nil)
    }

    @Test func gpaAveragesGradedClassesOverallAndByYear() {
        #expect(ProfileTranscript.gpa(classes) == "3.60")
        #expect(ProfileTranscript.gpaByYear(classes) == ["9": "3.65", "10": "3.50", "11": "3.70"])
        #expect(ProfileTranscript.gpa([]) == nil)
    }

    @Test func singleDigitOrZeroGradeCountsOnTheHundredPointScale() {
        #expect(ProfileTranscript.gradePoints("0") == 0)
        let list = [TranscriptClass(course: "A", year: "9", grade: "95"), TranscriptClass(course: "B", year: "9", grade: "0")]
        #expect(ProfileTranscript.gpa(list) == "2.00")
    }

    @Test func letterOnlyCountsWholeLetters() {
        #expect(ProfileTranscript.gradePoints("A-", method: "letter_only") == 4)
        #expect(ProfileTranscript.gradePoints("C-", method: "letter_only") == 2)
        #expect(ProfileTranscript.gradePoints("B+", method: "letter_only") == 3)
        #expect(ProfileTranscript.gradePoints("91", method: "letter_only") == 4)
        #expect(ProfileTranscript.gradePoints("P", method: "letter_only") == nil)
        let grades = [TranscriptClass(course: "X", year: "9", grade: "A-"), TranscriptClass(course: "Y", year: "9", grade: "B+"),
                      TranscriptClass(course: "Z", year: "10", grade: "P")]
        #expect(ProfileTranscript.gpa(grades) == "3.50")
        #expect(ProfileTranscript.gpa(grades, method: "letter_only") == "3.50")
        #expect(ProfileTranscript.gpa([TranscriptClass(course: "X", year: "9", grade: "A-")], method: "letter_only") == "4.00")
        #expect(ProfileTranscript.method(nil) == "plus_minus")
        #expect(ProfileTranscript.method("weighted") == "plus_minus")
    }

    @Test func summaryMatchesTheWebPanel() {
        #expect(ProfileTranscript.summary(classes, method: nil) == "7 classes · 1 Honors · 3 AP · 3.60 unweighted from these grades")
        let one = [TranscriptClass(course: "AP Lit", year: "12", level: "ap", grade: "A-")]
        #expect(ProfileTranscript.summary(one, method: "letter_only") == "1 class · 1 AP · 4.00 unweighted from these grades, whole letters (A- = 4.0)")
        #expect(ProfileTranscript.tag(for: classes[4]) == nil, "the name already says AP")
        #expect(ProfileTranscript.tag(for: TranscriptClass(course: "Chemistry", year: "11", level: "ap")) == "AP")
    }

    @Test func toFixedRoundsLikeJavaScript() {
        #expect(ProfileTranscript.fixed2(3.625) == "3.63", "an exact tie rounds up")
        #expect(ProfileTranscript.fixed2(1.005) == "1.00", "1.005 is just below the tie in binary")
        #expect(ProfileTranscript.fixed2(9.999) == "10.00")
        #expect(ProfileTranscript.fixed2(0.5) == "0.50")
        #expect(ProfileTranscript.fixed2(4) == "4.00")
    }

    @Test func collegeGpaIsUnitWeightedAndSkipsPassAndInProgress() {
        let list = [
            DualCourse(course: "MATH 1A", college: "Foothill College", grade: "A", units: "5"),
            DualCourse(course: "ENGL 1A", college: "Foothill College", grade: "B+", units: "4"),
            DualCourse(course: "PE 1", college: "Foothill College", grade: "P", units: "1"),
            DualCourse(course: "CS 1A", college: "Foothill College", units: "4.5"),
        ]
        #expect(ProfileTranscript.collegeGpa(list) == "3.69")
        #expect(ProfileTranscript.collegeGpa([]) == nil)
        #expect(ProfileTranscript.collegeSummary(list) == "4 courses · 14.5 units · college GPA 3.69")
        #expect(ProfileTranscript.collegeSummary([DualCourse(course: "X", college: "Y")]) == "1 course")
    }

    @Test func checksUseTheWebsWording() {
        #expect(ProfileTranscriptRules.transcriptError(classes) == nil)
        #expect(ProfileTranscriptRules.transcriptError([TranscriptClass(course: " ", year: "9")]) == "Give class 1 a name, or remove it.")
        #expect(ProfileTranscriptRules.collegeError([DualCourse(course: "MATH 1A", college: "")])
            == "College course 1 needs a course name and the college, or remove it.")
        #expect(ProfileTranscriptRules.collegeError([DualCourse(course: "MATH 1A", college: "Foothill", units: "five")])
            == "College course 1: units must be a number, like 4 or 4.5.")
    }

    @Test func cleanedDropsBlanksAndTheRegularLevel() {
        let c = ProfileTranscriptRules.cleaned(TranscriptClass(course: " Biology ", year: "10", term: " ", level: "regular", grade: ""))
        #expect(c == TranscriptClass(course: "Biology", year: "10"))
        let d = ProfileTranscriptRules.cleaned(DualCourse(course: "MATH 1A ", college: " Foothill", term: "", grade: "A", units: " 5"))
        #expect(d == DualCourse(course: "MATH 1A", college: "Foothill", grade: "A", units: "5"))
    }
}
