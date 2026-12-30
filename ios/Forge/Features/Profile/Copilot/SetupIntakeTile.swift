import SwiftUI

/// The quick start: paste a summary from an AI that knows the student, or fill in what they know and upload
/// files where they fit. Files are sent with the answers on Save. A half-filled form is kept on the device
/// until it's sent. Mirrors `OcIntakeTile` in public/hub/IntakeTile.jsx.
struct SetupIntakeTile: View {
    let model: SetupChatModel
    /// Sends the answer; true when the AI got it.
    let answer: (String) async -> Bool
    @State private var form = SetupIntakeForm()
    @State private var files: [SetupAttachedFile] = []
    @State private var loaded = false
    @State private var touched = false
    /// The form as first shown; a change from it counts as the student's.
    @State private var baseline: SetupIntakeForm?
    @State private var showYears = false
    @State private var saving = false
    @State private var error: String?

    private var draftKey: String { model.store.workspace.draftStorageKey }

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.md) {
            SetupAgentPaste { text in Task { _ = await answer(text) } }
            Text("Or fill in what you know. Skip anything you're not sure about, and upload files right where they fit.")
                .font(.forge(.subheadline)).foregroundStyle(Theme.body)

            group("You") {
                field("Name") { TextField("Name", text: $form.name).textContentType(.name) }
                HStack(alignment: .bottom, spacing: Theme.Spacing.sm) {
                    field("Class of") { TextField("2027", text: $form.gradYear).keyboardType(.numberPad) }
                    field("State") {
                        Picker("State", selection: $form.residency) {
                            Text("Choose").tag("")
                            ForEach(SetupIntakeForm.states, id: \.self) { Text($0).tag($0) }
                            Text("Outside the US").tag("INTL")
                        }
                        .pickerStyle(.menu)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .background(Theme.canvas, in: RoundedRectangle(cornerRadius: Theme.Radius.well, style: .continuous))
                    }
                }
                field("High school") { TextField("High school", text: $form.hs) }
                field("Citizenship") { chips("citizenship", $form.citizenship) }
            }

            group("Grades and tests") {
                field("Your school's grading scale", hint: "your transcript's grade key shows it") { chips("gpaScale", $form.gpaScale) }
                HStack(alignment: .bottom, spacing: Theme.Spacing.sm) {
                    field("Unweighted GPA", hint: "as on your transcript") { TextField("3.8", text: $form.gpaUnweighted).keyboardType(.decimalPad) }
                    field("Weighted GPA") { TextField("4.2", text: $form.gpaWeighted).keyboardType(.decimalPad) }
                }
                Button(showYears ? "Hide grades by year" : "Grades by year (optional)") { withMotion { showYears.toggle() } }
                    .font(.forge(.subheadline))
                    .buttonStyle(.forgeLink)
                if showYears {
                    field("9th grade GPA", hint: "unweighted, if you know it") { TextField("", text: $form.gpa9).keyboardType(.decimalPad) }
                    HStack(alignment: .bottom, spacing: Theme.Spacing.sm) {
                        field("10th grade GPA", hint: "unweighted") { TextField("", text: $form.gpa10).keyboardType(.decimalPad) }
                        field("11th grade GPA", hint: "unweighted") { TextField("", text: $form.gpa11).keyboardType(.decimalPad) }
                    }
                    field("10th–11th GPA", hint: "unweighted, if you know it") { TextField("", text: $form.gpaRecent).keyboardType(.decimalPad) }
                }
                HStack(alignment: .bottom, spacing: Theme.Spacing.sm) {
                    field("SAT") { TextField("", text: $form.sat).keyboardType(.numberPad).disabled(form.testOptional) }
                    field("ACT") { TextField("", text: $form.act).keyboardType(.numberPad).disabled(form.testOptional) }
                }
                Toggle("Not sending scores", isOn: $form.testOptional).font(.forge(.subheadline))
                field("My grades are") { chips("gpaTrend", $form.gpaTrend) }
                upload(slot: "grades", fallback: "Or just upload your transcripts")
            }

            group("What you want to study") {
                field("Majors you're considering", hint: "or Undecided") { TextField("Economics, maybe computer science", text: $form.intended) }
            }

            group("Campus") {
                field("Setting", hint: "pick any") { multiChips("settings", $form.settings) }
                field("Size") { chips("size", $form.size) }
                field("Regions", hint: "pick any") { multiChips("regions", $form.regions) }
                field("Anything else that matters", hint: "optional") { TextField("Strong student newspaper, near home…", text: $form.campusNotes) }
                field("Schools you already like", hint: "optional") { TextField("Northwestern, UCLA…", text: $form.likedSchools) }
            }

            group("Activities and awards") {
                field("One per line: what it is, your role, grades, hours a week", hint: "rough is fine") {
                    TextField("Student news show, co-executive producer, 9–12, 10 hrs/wk", text: $form.activities, axis: .vertical)
                        .lineLimit(3...8)
                        .frame(minHeight: 66, alignment: .top)
                        .fixedSize(horizontal: false, vertical: true)
                }
                upload(slot: "activities", fallback: "Or just upload your resume or activities list")
            }

            group("Money") {
                Text("Colleges price by family income, so this is how Forge estimates what each school would really cost you. It's saved in your Forge workspace and shared with the AI you connected (ChatGPT or Grok) so it can build your list.")
                    .font(.forge(.footnote)).foregroundStyle(Theme.mute)
                    .fixedSize(horizontal: false, vertical: true)
                field("Family income per year") { chips("incomeBracket", $form.incomeBracket) }
                field("What your family can pay per year") { chips("budget", $form.budget) }
                field("Applying for need-based aid?") { chips("needAid", $form.needAid) }
                field("First in your family to go to college?") { chips("firstGen", $form.firstGen) }
            }

            group("Your list") {
                field("Mix of schools") { chips("ambition", $form.ambition) }
                HStack(alignment: .bottom, spacing: Theme.Spacing.sm) {
                    field("With supplements", hint: "all UCs = 1") {
                        TextField("6–10", text: $form.suppCount).keyboardType(.numberPad).disabled(form.recommendCounts)
                    }
                    field("No supplements") {
                        TextField("2–5", text: $form.noSuppCount).keyboardType(.numberPad).disabled(form.recommendCounts)
                    }
                }
                Toggle("Not sure: recommend for me", isOn: $form.recommendCounts).font(.forge(.subheadline))
                field("Early Decision (binding)?") { chips("ed", $form.ed) }
            }

            if !files.isEmpty { attached }
            PrimaryButton(title: "Save and continue", isLoading: saving, action: save)
            Text("You can change any of this later in your profile.").font(.forge(.caption)).foregroundStyle(Theme.mute)
            if let error { Text(error).font(.forge(.footnote)).foregroundStyle(Theme.bad) }
        }
        .textFieldStyle(ForgeFieldStyle(onCard: true))
        .disabled(saving)
        .onAppear(perform: restore)
        .onChange(of: form) {
            if form != baseline { touched = true }
            keepDraft()
        }
        .onChange(of: files) { keepDraft() }
    }

    /// Prefills from the workspace, then lays a saved draft over it.
    private func restore() {
        guard !loaded else { return }
        loaded = true
        if let draft = SetupIntakeDraft.load(draftKey) {
            form = draft.form
            files = draft.files
            touched = true
        } else {
            form = SetupIntakeForm(workspace: model.store.workspace, gpaScale: model.snapshot?.gpaScale)
        }
        baseline = form
        showYears = !(form.gpa9 + form.gpa10 + form.gpa11 + form.gpaRecent).isEmpty
    }

    private func keepDraft() {
        guard loaded, touched else { return }
        SetupIntakeDraft(form: form, files: files).save(draftKey)
    }

    private func upload(slot: String, fallback: String) -> some View {
        SetupUploadTile(model: model, compact: true, title: SetupIntakeDraft.title(slot: slot, files: files, fallback: fallback),
                        onUploaded: { names in
                            touched = true
                            files = SetupIntakeDraft.adding(names, slot: slot, to: files)
                        })
            .padding(.top, Theme.Spacing.xs)
    }

    /// Files waiting for Save; tapping one drops it.
    private var attached: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            FlowLayout(spacing: Theme.Spacing.xs) {
                ForEach(files, id: \.name) { file in
                    Button { files.removeAll { $0.name == file.name } } label: {
                        Label(file.name, systemImage: "xmark").labelStyle(.titleAndIcon).font(.forge(.footnote))
                    }
                    .buttonStyle(.forgeSmallQuiet)
                    .accessibilityLabel("Don't send \(file.name)")
                }
            }
            Text("Sent with your answers when you save.").font(.forge(.caption)).foregroundStyle(Theme.mute)
        }
    }

    private func group(_ title: String, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.sm) {
            Text(title).font(.forgeTitle(.title3)).foregroundStyle(Theme.ink)
            content()
        }
        .padding(Theme.Spacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.plane, in: RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous))
    }

    private func field(_ label: String, hint: String? = nil, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            VStack(alignment: .leading, spacing: 1) {
                Text(label).font(.forge(.footnote, weight: .medium)).foregroundStyle(Theme.ink)
                if let hint { Text(hint).font(.forge(.caption)).foregroundStyle(Theme.mute) }
            }
            .fixedSize(horizontal: false, vertical: true)
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// One choice; tapping the picked chip clears it.
    private func chips(_ key: String, _ value: Binding<String?>) -> some View {
        FlowLayout(spacing: Theme.Spacing.xs) {
            ForEach(SetupIntakeForm.choices[key] ?? [], id: \.label) { choice in
                SetupChip(label: choice.label, on: value.wrappedValue == choice.value) {
                    value.wrappedValue = value.wrappedValue == choice.value ? nil : choice.value
                }
            }
        }
    }

    private func multiChips(_ key: String, _ value: Binding<[String]>) -> some View {
        FlowLayout(spacing: Theme.Spacing.xs) {
            ForEach(SetupIntakeForm.choices[key] ?? [], id: \.label) { choice in
                SetupChip(label: choice.label, on: value.wrappedValue.contains(choice.value)) {
                    value.wrappedValue = SetupIntakeForm.toggled(value.wrappedValue, choice.value)
                }
            }
        }
    }

    private func save() {
        let built = form.build()
        let names = files.map(\.name)
        guard !built.said.isEmpty || !names.isEmpty else {
            error = "Fill in anything you know, or use one of the other ways above."
            return
        }
        saving = true
        error = nil
        Task {
            defer { saving = false }
            do {
                if !built.patch.isEmpty {
                    try await model.store.api.setupPatch(built.patch)
                    await model.store.refresh()
                }
                // The draft goes only once the AI has the answer; if that turn fails, the form comes back filled in.
                if await answer(built.message(files: names)) {
                    touched = false
                    SetupIntakeDraft.clear(draftKey)
                }
            } catch {
                self.error = APIError.wrap(error).message
            }
        }
    }
}

struct SetupChip: View {
    let label: String
    let on: Bool
    let action: () -> Void

    var body: some View {
        Button {
            Haptics.selection()
            action()
        } label: {
            Text(label)
                .font(.forge(.footnote, weight: .medium))
                .foregroundStyle(on ? Theme.onPrimary : Theme.ink)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(on ? Theme.ink : Theme.raised, in: RoundedRectangle(cornerRadius: Theme.Radius.control, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// "Have an AI that knows you?": copy a prompt into another assistant, paste its summary back.
private struct SetupAgentPaste: View {
    let answer: (String) -> Void
    @State private var open = false
    @State private var copied = false
    @State private var text = ""

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.sm) {
            Text("Have an AI that knows you?").font(.forge(.subheadline, weight: .semibold)).foregroundStyle(Theme.ink)
            Text("Copy this prompt into ChatGPT, Claude or another assistant, then paste its summary here. Forge fills in what it can and asks about the rest.")
                .font(.forge(.footnote)).foregroundStyle(Theme.body)
            HStack(spacing: Theme.Spacing.sm) {
                Button(copied ? "Copied" : "Copy prompt", systemImage: copied ? "checkmark" : "doc.on.doc") {
                    UIPasteboard.general.string = SetupIntakeForm.agentPrompt
                    Haptics.success()
                    copied = true
                }
                .buttonStyle(.forgeSecondary)
                .fixedSize()
                Button(open ? "Hide" : "Paste a summary") { withMotion { open.toggle() } }
                    .font(.forge(.subheadline))
                    .buttonStyle(.forgeLink)
            }
            if open {
                TextField("Paste what your AI wrote about you", text: $text, axis: .vertical)
                    .lineLimit(4...10)
                    .forgeField(onCard: true)
                    .onChange(of: text) { if text.count > 7000 { text = String(text.prefix(7000)) } }
                Button("Use this summary") { answer(SetupIntakeForm.pastedSummaryMessage(text)) }
                    .buttonStyle(.forgePrimary)
                    .fixedSize()
                    .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).count < 40)
            }
        }
        .padding(Theme.Spacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.plane, in: RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous))
    }
}
