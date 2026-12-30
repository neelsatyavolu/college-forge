import SwiftUI

/// The AI-writing detectors a student connects with their own account (DetectorPanel in public/hub/AiCheck.jsx):
/// GET /api/<detector> for status, POST {action: "connect", email, password} or {action: "disconnect"}.
enum MoreDetector: String, Codable, CaseIterable, Identifiable, Sendable {
    case gptzero, pangram

    var id: String { rawValue }
    var name: String { self == .gptzero ? "GPTZero" : "Pangram" }
    var path: String { "/api/\(rawValue)" }

    var help: String {
        switch self {
        case .gptzero:
            "Check essay drafts for AI writing with your own GPTZero account. Each check sends that essay’s text to GPTZero and uses words from your GPTZero plan. Forge keeps your GPTZero password encrypted and never shows it again. Accounts that sign in to GPTZero with Google need a GPTZero password first."
        case .pangram:
            "Check essay drafts for AI writing with your own Pangram account. Each check sends that essay’s text to Pangram and uses credits from your Pangram plan (1 credit per 100 words). Forge keeps your Pangram password encrypted and never shows it again. Accounts that sign in to Pangram with Google or Apple need a Pangram password first."
        }
    }
}

/// `data` of the detector routes. `email` is partly hidden by the server.
struct MoreDetectorStatus: Decodable, Hashable, Sendable {
    var connected: Bool
    var email: String
    var failed: Bool
    var error: String
}

extension MoreDetectorStatus {
    private enum CodingKeys: String, CodingKey { case connected, email, failed, error }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        connected = c.bool(.connected)
        email = c.string(.email)
        failed = c.bool(.failed)
        error = c.string(.error)
    }
}

extension APIClient {
    func moreDetectorStatus(_ detector: MoreDetector) async throws -> MoreDetectorStatus {
        try await get(detector.path, as: DataEnvelope<MoreDetectorStatus>.self).data
    }

    func moreDetector(_ detector: MoreDetector, _ body: [String: String]) async throws -> MoreDetectorStatus {
        try await post(detector.path, body: body, as: DataEnvelope<MoreDetectorStatus>.self).data
    }
}

struct MoreDetectorsView: View {
    var body: some View {
        ForgeList {
            ForEach(MoreDetector.allCases) { MoreDetectorSection(detector: $0) }
        }
        .forgeScreenBackground()
        .forgeBar("AI writing checks")
    }
}

private struct MoreDetectorSection: View {
    let detector: MoreDetector
    @Environment(WorkspaceStore.self) private var store
    @State private var status: MoreDetectorStatus?
    @State private var email = ""
    @State private var password = ""
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        Section {
            if let status, status.connected {
                LabeledValueRow(label: "Connected as", value: status.email)
                Button(busy ? "Disconnecting…" : "Disconnect", role: .destructive) { send(["action": "disconnect"]) }
                    .foregroundStyle(Theme.bad)
                    .disabled(busy)
            } else if let status {
                if status.failed, !status.error.isEmpty {
                    Text(status.error).foregroundStyle(Theme.bad)
                }
                TextField("\(detector.name) email", text: $email)
                    .textContentType(.username)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                SecureField("Password", text: $password)
                Button(busy ? "Connecting…" : "Connect") { connect() }
                    .disabled(busy || trimmedEmail.isEmpty || password.isEmpty)
            } else if error == nil {
                ProgressView().frame(maxWidth: .infinity)
            }
            if let error {
                Text(error).foregroundStyle(Theme.bad)
            }
        } header: {
            SectionTitle(detector.name)
        } footer: { SectionNote {
            Text(detector.help)
        } }
        .task { await load() }
    }

    private var trimmedEmail: String { email.trimmingCharacters(in: .whitespaces) }

    private func load() async {
        do { status = try await store.api.moreDetectorStatus(detector) } catch { self.error = APIError.wrap(error).message }
    }

    private func connect() {
        guard trimmedEmail.count <= 254, password.count <= 256 else {
            error = "Check the email and password."
            return
        }
        send(["action": "connect", "email": trimmedEmail, "password": password])
    }

    private func send(_ body: [String: String]) {
        busy = true
        error = nil
        Task {
            do {
                status = try await store.api.moreDetector(detector, body)
                password = ""
                Haptics.success()
            } catch {
                self.error = APIError.wrap(error).message
                Haptics.error()
            }
            busy = false
        }
    }
}
