import SwiftUI

extension View {
    /// Fills the screen with the good news when `admittedID` names an application, then clears it.
    func admissionReveal(_ admittedID: Binding<String?>) -> some View {
        fullScreenCover(item: Binding(
            get: { admittedID.wrappedValue.map(AdmittedApp.init) },
            set: { admittedID.wrappedValue = $0?.id }
        )) { AdmissionReveal(appID: $0.id) }
    }
}

private struct AdmittedApp: Identifiable {
    let id: String
}

/// The moment an admission opens: a dark screen in both themes, with the marker drawn once across the outcome.
/// The letter, awards and record buttons wait on the screen underneath.
struct AdmissionReveal: View {
    let appID: String
    @Environment(WorkspaceStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var celebrate = 0

    /// Nil as soon as the decision no longer reads as an admission.
    private var app: TrackedApplication? {
        store.application(id: appID).flatMap { DecisionLogic.isConfirmedAdmission($0.decision) ? $0 : nil }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Spacer(minLength: 0)
            if let app, let result = app.decision.result { outcome(app, label: result.label) }
            Spacer(minLength: 0)
            Spacer(minLength: 0)
            Button { dismiss() } label: { Text("Continue").frame(maxWidth: .infinity) }
                .buttonStyle(.forgePrimary)
        }
        .padding(.horizontal, Theme.Spacing.lg)
        .padding(.vertical, Theme.Spacing.md)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .overlay { CelebrationBurst(trigger: celebrate) }
        .background(Theme.canvas.ignoresSafeArea())
        .environment(\.colorScheme, .dark)
        .preferredColorScheme(.dark)
        .task { if app != nil { celebrate += 1 } }
        .onChange(of: app == nil, initial: true) { _, gone in if gone { dismiss() } }
    }

    private func outcome(_ app: TrackedApplication, label: String) -> some View {
        let words = app.decision.portalText
        return VStack(alignment: .leading, spacing: 0) {
            SchoolLogo(name: app.name, path: app.logo, config: store.config, size: 56, bleedsFilledTiles: true)
            Text(app.name)
                .font(.forge(.title3, weight: .medium))
                .foregroundStyle(Theme.body)
                .padding(.top, Theme.Spacing.lg)
            Text(label)
                .font(.custom(ForgeFonts.Face.sans.family, size: 48, relativeTo: .largeTitle).weight(.semibold))
                .minimumScaleFactor(0.6)
                .lineLimit(1)
                .highlighted()
                .padding(.top, Theme.Spacing.sm)
            if !words.isEmpty, words.caseInsensitiveCompare(label) != .orderedSame {
                ViewThatFits(in: .vertical) {
                    portalText(words)
                    ScrollView { portalText(words) }
                }
                .padding(.top, Theme.Spacing.lg)
            }
        }
    }

    private func portalText(_ words: String) -> some View {
        Text(words)
            .font(.forge(.body))
            .foregroundStyle(Theme.ink)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}
