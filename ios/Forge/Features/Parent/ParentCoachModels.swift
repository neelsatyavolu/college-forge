import Foundation

/// A writing coach's view of one student (GET /api/parent/:id with `role: "coach"`, lib/parent-view.ts
/// essaysView): every essay prompt the student shows, its draft and status, and this coach's own comments.
struct ParentCoachData: Decodable, Sendable {
    struct School: Decodable, Sendable, Hashable {
        var slug: String
        var name: String

        private enum CodingKeys: String, CodingKey { case slug, name }

        init(from decoder: any Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            slug = c.string(.slug)
            name = c.string(.name)
        }
    }

    /// One heading on the page: the Common App, then each school with supplements.
    struct Group: Identifiable, Sendable {
        var key: String
        var title: String
        var items: [Essay]
        var id: String { key }
    }

    var student: ParentDashboardData.Student
    var essays: EssaySet
    var schools: [School]
    var essayDrafts: [String: String]
    /// Essay id to "draft" or "final".
    var essayStatus: [String: String]
    var notes: [CounselorNote]

    private enum CodingKeys: String, CodingKey { case student, essays, schools, essayDrafts, essayStatus, notes }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        student = try c.decode(ParentDashboardData.Student.self, forKey: .student)
        essays = c.value(.essays, EssaySet(commonApp: [], supplements: [:]))
        schools = c.array(.schools)
        essayDrafts = c.dictionary(.essayDrafts)
        essayStatus = c.dictionary(.essayStatus)
        notes = c.array(.notes)
    }

    /// The student's first name, as the server sends it.
    var name: String { student.name.isEmpty ? "Your student" : student.name }

    var groups: [Group] {
        let common = Group(key: "common", title: "Common App", items: essays.commonApp)
        let schoolGroups = schools.map { Group(key: $0.slug, title: $0.name, items: essays.supplements[$0.slug] ?? []) }
        return ([common] + schoolGroups).filter { !$0.items.isEmpty }
    }

    func draft(_ essay: Essay) -> String { essayDrafts[essay.id] ?? "" }

    func comments(on essay: Essay) -> [CounselorNote] { notes.filter { $0.essayId == essay.id } }

    /// "Final", "Draft" or "" (no draft yet), as on the web.
    func statusLabel(_ essay: Essay) -> String {
        let status = essayStatus[essay.id] ?? (draft(essay).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "" : "draft")
        switch status {
        case "": return ""
        case "final": return "Final"
        default: return "Draft"
        }
    }
}

extension APIClient {
    private func coachPath(_ id: String) -> String {
        "/api/parent/" + (id.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(CharacterSet(charactersIn: "-_"))) ?? "")
    }

    func parentCoachEssays(id: String) async throws -> ParentCoachData {
        try await get(coachPath(id), as: DataEnvelope<ParentCoachData>.self).data
    }

    /// A coach's comment on one essay. Returns the refreshed view.
    func postCoachComment(studentID: String, essayID: String, body: String) async throws -> ParentCoachData {
        let fields: [String: JSONValue] = ["action": .string("note"), "essayId": .string(essayID), "body": .string(body)]
        let reply: DataEnvelope<ParentCoachData> = try await post(coachPath(studentID), body: fields)
        return reply.data
    }

    func deleteCoachComment(studentID: String, noteID: String) async throws -> ParentCoachData {
        let fields: [String: JSONValue] = ["action": .string("delete-note"), "noteId": .string(noteID)]
        let reply: DataEnvelope<ParentCoachData> = try await post(coachPath(studentID), body: fields)
        return reply.data
    }
}

extension ParentStudent {
    var isCoach: Bool { role == "coach" }

    /// "Parent", "Counselor" or "Writing coach" (ROLE_LABEL in public/hub/ParentDashboard.jsx).
    var roleLabel: String { isCoach ? "Writing coach" : followerRole.label }
}

/// How the roster sorts (SORTS in public/hub/ParentDashboard.jsx).
enum ParentRosterSort: String, CaseIterable, Identifiable, Sendable {
    case attention, next, name

    var id: String { rawValue }

    var label: String {
        switch self {
        case .attention: "Needs a look first"
        case .next: "Next deadline"
        case .name: "Name"
        }
    }

    /// Students whose name contains `query`, sorted like the web's `sortStudents`.
    static func shown(_ students: [ParentStudent], query: String, by sort: ParentRosterSort) -> [ParentStudent] {
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        let matching = students.filter { q.isEmpty || $0.name.lowercased().contains(q) }
        func next(_ s: ParentStudent) -> String { s.summary.next?.date ?? "9999" }
        func byName(_ a: ParentStudent, _ b: ParentStudent) -> Bool { a.name.localizedCompare(b.name) == .orderedAscending }
        return matching.sorted { a, b in
            switch sort {
            case .name:
                return byName(a, b)
            case .next:
                return next(a) != next(b) ? next(a) < next(b) : byName(a, b)
            case .attention:
                if a.summary.attention != b.summary.attention { return a.summary.attention > b.summary.attention }
                return next(a) != next(b) ? next(a) < next(b) : byName(a, b)
            }
        }
    }
}
