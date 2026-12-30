import SwiftUI

/// A state: a small dot and a word, never a filled pill. Without a dot it is a quiet tag.
struct Badge: View {
    let text: String
    var tone: Color = Theme.mute
    var showsDot = true

    var body: some View {
        HStack(spacing: 6) {
            if showsDot {
                Circle().fill(tone).frame(width: 7, height: 7)
            }
            Text(text)
                .font(.forge(.footnote, weight: .medium))
                .foregroundStyle(showsDot ? Theme.body : Theme.mute)
                .lineLimit(1)
        }
        .accessibilityElement(children: .combine)
    }
}

/// An application's status.
struct StatusBadge: View {
    let status: AppStatus

    var body: some View {
        Badge(text: status.label, tone: status.tone)
            .accessibilityLabel("Status: \(status.label)")
    }
}

#Preview {
    VStack(alignment: .leading, spacing: 8) {
        ForEach(AppStatus.all) { StatusBadge(status: $0) }
        Badge(text: "Reach", tone: CollegeTier.reach.tone)
    }
    .padding()
}
