import SwiftUI

/// Edits "About you" or "GPA and SAT". Both share one draft so saving one never clears the other.
struct IdentityEditorView: View {
    enum Part { case about, academics }

    let section: Part
    @Environment(WorkspaceStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var draft = ProfileIdentityDraft()
    @State private var original = ProfileIdentityDraft()
    @State private var loaded = false
    @State private var saving = false
    @State private var error: APIError?

    var body: some View {
        ForgeList {
            switch section {
            case .about: aboutFields
            case .academics: academicFields
            }
        }
        .forgeBar(section == .about ? "About you" : "GPA and SAT", holdsBack: draft != original)
        .navigationBarTitleDisplayMode(.inline)
        .forgeScreenBackground()
        .toolbar {
            ForgeBarItem(placement: .confirmationAction) {
                if saving { ProgressView() } else {
                    Button("Save", action: save).disabled(draft == original || draft.error != nil)
                }
            }
        }
        .toolbar {
            if draft != original {
                ForgeBarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
            }
        }
        .onAppear {
            guard !loaded else { return }
            draft = ProfileIdentityDraft(workspace: store.workspace)
            original = draft
            loaded = true
        }
        .errorAlert($error, title: "Couldn't save")
    }

    @ViewBuilder private var aboutFields: some View {
        Section {
            ProfileLabeledField(label: "Name", text: $draft.name, prompt: "Alex Rivera")
            ProfileLabeledField(label: "High school", text: $draft.hs, prompt: "Lincoln High")
            ProfileLabeledField(label: "Grad year", text: $draft.gradYear, prompt: "2027", keyboard: .numberPad)
            ProfileLabeledField(label: "Intended major", text: $draft.intended, prompt: "Biology")
        } header: {
            SectionTitle("Basics")
        } footer: { SectionNote {
            if let e = ProfileRules.gradYearError(draft.gradYear) { Text(e).foregroundStyle(Theme.bad) }
        } }
        Section(header: SectionTitle("Details")) {
            ProfileLabeledField(label: "Cycle", text: $draft.cycle, prompt: "Fall 2027")
            ProfileLabeledField(label: "Year label", text: $draft.yearLabel, prompt: "Class of 2027")
            ProfileLabeledField(label: "Location", text: $draft.location, prompt: "Austin, TX")
            ProfileLabeledField(label: "Counselor", text: $draft.counselor, prompt: "Ms. Lee")
            ProfileLabeledField(label: "Residency", text: $draft.residency, prompt: "Texas resident")
        }
    }

    @ViewBuilder private var academicFields: some View {
        Section {
            ProfileLabeledField(label: "Weighted", text: $draft.gpaWeighted, prompt: "4.25", keyboard: .decimalPad)
            ProfileLabeledField(label: "Unweighted", text: $draft.gpaUnweighted, prompt: "3.80", keyboard: .decimalPad)
        } header: {
            SectionTitle("GPA")
        } footer: { SectionNote {
            let gpaError = ProfileRules.weightedGPAError(draft.gpaWeighted) ?? ProfileRules.unweightedGPAError(draft.gpaUnweighted)
            Text(gpaError ?? "Optional. Weighted is on a 0–6 scale, unweighted 0–4.")
                .foregroundStyle(gpaError == nil ? Theme.mute : Theme.bad)
        } }
        Section {
            ForEach(GPAYears.all, id: \.key) { year in
                ProfileLabeledField(label: year.label, text: yearBinding(year.key),
                                    prompt: year.key == "12" ? "if you have it" : "3.70", keyboard: .decimalPad)
            }
        } header: {
            SectionTitle("Unweighted GPA by year")
        } footer: { SectionNote {
            let error = GPAYears.firstError(draft.gpaByYear)
            Text(error ?? "Optional. Two or more years set your grade trend.")
                .foregroundStyle(error == nil ? Theme.mute : Theme.bad)
        } }
        Section {
            ProfileLabeledField(label: "SAT", text: $draft.sat, prompt: "1400", keyboard: .numberPad)
            ProfileLabeledField(label: "Note", text: $draft.satNote, prompt: "790 M / 750 EBRW")
        } header: {
            SectionTitle("SAT")
        } footer: { SectionNote {
            Text(ProfileRules.satError(draft.sat) ?? "Optional. A whole number from 400 to 1600. Add a note like \"Test optional\".")
                .foregroundStyle(ProfileRules.satError(draft.sat) == nil ? Theme.mute : Theme.bad)
        } }
    }

    private func yearBinding(_ key: String) -> Binding<String> {
        Binding(get: { draft.gpaByYear[key] ?? "" }, set: { draft.gpaByYear[key] = $0.isEmpty ? nil : $0 })
    }

    private func save() {
        saving = true
        Task {
            defer { saving = false }
            do {
                try await store.saveIdentity(draft)
                original = draft
                Haptics.success()
                dismiss()
            } catch {
                self.error = APIError.wrap(error)
                Haptics.error()
            }
        }
    }
}

/// A form row with the label on the left and the field on the right.
struct ProfileLabeledField: View {
    let label: String
    @Binding var text: String
    var prompt = ""
    var keyboard: UIKeyboardType = .default

    var body: some View {
        LabeledContent(label) {
            TextField(label, text: $text, prompt: Text(prompt))
                .keyboardType(keyboard)
                .textFieldStyle(.plain)
                .multilineTextAlignment(.trailing)
        }
    }
}
