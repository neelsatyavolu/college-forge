import SwiftUI

/// "What goes on it" and "Format" for the synced calendar (public/hub/CalendarOptions.jsx). Each change saves
/// right away through POST /api/workspace/calendar {action: "prefs"}.
struct MoreCalendarOptionsSection: View {
    @Binding var prefs: MoreCalendarPrefs
    @Environment(WorkspaceStore.self) private var store
    @State private var busy = false
    @State private var error: APIError?

    var body: some View {
        Section {
            ForEach(MoreCalendarPrefs.kinds, id: \.key) { kind in
                Toggle(kind.label, isOn: Binding(
                    get: { prefs.includes(kind.key) },
                    set: { on in save(["include": .object([kind.key: .bool(on)])]) }
                ))
            }
        } header: {
            SectionTitle("What goes on it")
        }
        .disabled(busy)
        Section {
            Picker("Titles", selection: stringBinding(\.titles, field: "titles")) {
                ForEach(MoreCalendarPrefs.titleOptions, id: \.value) { Text($0.label).tag($0.value) }
            }
            .errorAlert($error)
            Picker("School names", selection: stringBinding(\.names, field: "names")) {
                ForEach(MoreCalendarPrefs.nameOptions, id: \.value) { Text($0.label).tag($0.value) }
            }
            Picker("Deadline reminder", selection: intBinding(\.deadlineReminderDays, field: "deadlineReminderDays")) {
                ForEach(MoreCalendarPrefs.reminderOptions, id: \.value) { Text($0.label).tag($0.value) }
            }
            Picker("Decision alert", selection: intBinding(\.decisionAlertMinutes, field: "decisionAlertMinutes")) {
                ForEach(MoreCalendarPrefs.alertOptions, id: \.value) { Text($0.label).tag($0.value) }
            }
        } header: {
            SectionTitle("Format")
        } footer: { SectionNote {
            Text("Decisions with a known release time show as a 15-minute block marked free; without one, as an all-day event. Each links to the school's portal and its page in Forge.")
        } }
        .disabled(busy)
    }

    private func stringBinding(_ path: KeyPath<MoreCalendarPrefs, String>, field: String) -> Binding<String> {
        Binding(get: { prefs[keyPath: path] }, set: { save([field: .string($0)]) })
    }

    private func intBinding(_ path: KeyPath<MoreCalendarPrefs, Int>, field: String) -> Binding<Int> {
        Binding(get: { prefs[keyPath: path] }, set: { save([field: .number(Double($0))]) })
    }

    private func save(_ change: [String: JSONValue]) {
        busy = true
        Task {
            do {
                if let saved = try await store.api.moreSaveCalendarPrefs(change) { prefs = saved }
            } catch {
                self.error = APIError.wrap(error)
                Haptics.error()
            }
            busy = false
        }
    }
}
