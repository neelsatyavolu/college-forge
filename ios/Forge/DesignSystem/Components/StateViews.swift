import SwiftUI

/// An empty state: what goes here, one line of guidance and an optional action.
struct EmptyStateView: View {
    let systemImage: String
    let title: String
    let message: String
    var actionTitle: String?
    var action: (() -> Void)?

    var body: some View {
        if let actionTitle, let action {
            StateLayout(systemImage: systemImage, title: title, message: message) {
                Button(actionTitle, action: action).buttonStyle(.forgePrimary)
            }
        } else {
            StateLayout(systemImage: systemImage, title: title, message: message)
        }
    }
}

/// Icon, title, words and buttons in a narrow centered column. The shape every empty and error state shares.
struct StateLayout<Actions: View>: View {
    let systemImage: String
    let title: String
    var message: String?
    @ViewBuilder var actions: Actions

    var body: some View {
        VStack(spacing: 0) {
            Image(systemName: systemImage)
                .font(.system(size: 26, weight: .regular))
                .foregroundStyle(Theme.mute)
                .frame(height: 32)
                .padding(.bottom, Theme.Spacing.sm)
                .accessibilityHidden(true)
            Text(title)
                .font(.forgeTitle(.title3))
                .foregroundStyle(Theme.ink)
                .accessibilityAddTraits(.isHeader)
            if let message {
                Text(message)
                    .font(.forge(.subheadline))
                    .foregroundStyle(Theme.mute)
                    .padding(.top, 6)
            }
            if Actions.self != EmptyView.self {
                VStack(spacing: Theme.Spacing.sm) { actions }
                    .fixedSize(horizontal: true, vertical: false)
                    .padding(.top, Theme.Spacing.lg)
            }
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: 320)
        .padding(.vertical, Theme.Spacing.lg)
        .padding(.horizontal, Theme.Spacing.gutter)
        .frame(maxWidth: .infinity)
    }
}

extension StateLayout where Actions == EmptyView {
    init(systemImage: String, title: String, message: String? = nil) {
        self.init(systemImage: systemImage, title: title, message: message) { EmptyView() }
    }

    /// A search that found nothing.
    static func search(_ query: String) -> Self {
        Self(systemImage: "magnifyingglass", title: "Nothing found", message: "Nothing matches “\(query)”. Check the spelling or try fewer words.")
    }
}

/// A full-screen wait: the highlighter sweeping, with an optional caption.
struct LoadingView: View {
    var label: String?

    var body: some View {
        VStack(spacing: Theme.Spacing.md) {
            MarkerSweep(width: 56)
            if let label {
                Text(label).font(.forge(.subheadline)).foregroundStyle(Theme.mute)
            }
        }
        .padding(Theme.Spacing.lg)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(label ?? "Loading")
    }
}

/// A full-screen error with a retry button, for a first load that failed.
struct ErrorStateView: View {
    let error: APIError
    var retry: (() async -> Void)?

    var body: some View {
        StateLayout(
            systemImage: error == .offline ? "wifi.slash" : "exclamationmark.triangle",
            title: "Couldn't load", message: error.message
        ) {
            if let retry {
                Button("Try again") { Task { await retry() } }.buttonStyle(.forgePrimary)
            }
        }
        .frame(maxHeight: .infinity)
    }
}

/// An inline banner for a failure that doesn't replace the screen (a refresh or save that failed).
struct ErrorBanner: View {
    let message: String
    var retry: (() -> Void)?
    var dismiss: (() -> Void)?

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.sm) {
            Circle().fill(Theme.bad).frame(width: 7, height: 7).alignmentGuide(.firstTextBaseline) { $0[.bottom] + 2 }
            Text(message)
                .font(.forge(.subheadline))
                .foregroundStyle(Theme.ink)
                .frame(maxWidth: .infinity, alignment: .leading)
            if let retry {
                Button("Retry", action: retry)
                    .font(.forge(.subheadline))
                    .buttonStyle(.forgeLink)
            }
            if let dismiss {
                Button(action: dismiss) {
                    Image(systemName: "xmark")
                        .font(.forge(.footnote, weight: .semibold))
                        .foregroundStyle(Theme.mute)
                        .contentShape(Rectangle().inset(by: -14))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Dismiss")
            }
        }
        .padding(14)
        .background(Theme.plane, in: RoundedRectangle(cornerRadius: Theme.Radius.well, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

extension View {
    /// Shows an alert for an `APIError` and clears it when dismissed.
    func errorAlert(_ error: Binding<APIError?>, title: String = "Something went wrong") -> some View {
        alert(title, isPresented: Binding(get: { error.wrappedValue != nil }, set: { if !$0 { error.wrappedValue = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(error.wrappedValue?.message ?? "")
        }
    }
}

#Preview("Empty") {
    EmptyStateView(systemImage: "tray", title: "No applications yet", message: "Add the schools you're applying to.", actionTitle: "Add a school") {}
}

#Preview("Banner") {
    ErrorBanner(message: "You're offline. Check your connection and try again.", retry: {}, dismiss: {})
        .padding()
}
