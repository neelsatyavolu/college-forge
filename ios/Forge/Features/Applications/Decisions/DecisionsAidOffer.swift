import Foundation

/// The aid offer form's text, as the student typed it. The server checks the amounts ("$12,000" is fine)
/// and drops blank ones (AidOfferEditor in public/hub/DecisionBoard.jsx).
struct DecisionsAidOfferDraft: Equatable, Sendable {
    var costOfAttendance = ""
    var grants = ""
    var loans = ""
    var workStudy = ""
    var notes = ""

    init(_ offer: AidOffer? = nil) {
        func amount(_ v: Int?) -> String { v.map(String.init) ?? "" }
        costOfAttendance = amount(offer?.costOfAttendance)
        grants = amount(offer?.grants)
        loans = amount(offer?.loans)
        workStudy = amount(offer?.workStudy)
        notes = offer?.notes ?? ""
    }

    /// The trimmed, non-blank fields, keyed as the server names them.
    var fields: [String: String] {
        let all = ["costOfAttendance": costOfAttendance, "grants": grants, "loans": loans, "workStudy": workStudy, "notes": notes]
        return all.mapValues { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.value.isEmpty }
    }
}

/// POST /api/applications `update` with `edit.aidOffer`: the fields to save, or null to remove the offer.
/// Core's `ApplicationEdit` drops nil fields, so it can't send the null.
struct DecisionsAidOfferUpdate: Encodable, Sendable {
    let id: String
    /// Nil removes the offer.
    let offer: [String: String]?

    private enum Keys: String, CodingKey { case action, id, edit }
    private enum EditKeys: String, CodingKey { case aidOffer }

    func encode(to encoder: any Encoder) throws {
        var c = encoder.container(keyedBy: Keys.self)
        try c.encode("update", forKey: .action)
        try c.encode(id, forKey: .id)
        var edit = c.nestedContainer(keyedBy: EditKeys.self, forKey: .edit)
        if let offer { try edit.encode(offer, forKey: .aidOffer) } else { try edit.encodeNil(forKey: .aidOffer) }
    }
}

extension WorkspaceStore {
    /// Saves or (nil) removes a school's aid offer, then reloads the tracker so every screen shows it.
    func saveAidOffer(_ offer: [String: String]?, forApplication id: String) async throws {
        let _: ApplicationsResponse = try await api.post("/api/applications", body: DecisionsAidOfferUpdate(id: id, offer: offer))
        await refreshApplications()
    }
}
