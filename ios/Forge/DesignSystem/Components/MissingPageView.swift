import SwiftUI

/// Shown when the thing a screen was opened for is gone: what happened and the way back.
struct MissingPageView: View {
    let systemImage: String
    let title: String
    let message: String
    var back = "Go back"
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        EmptyStateView(systemImage: systemImage, title: title, message: message, actionTitle: back) { dismiss() }
    }
}
