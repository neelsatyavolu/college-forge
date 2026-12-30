import SwiftUI

/// Opens one essay in the editor.
struct EssayRoute: Hashable {
    let id: String
}

/// Color for a length: red over the limit, amber near it, teal otherwise.
enum EssayLengthTone {
    static func color(count: Int, essay: Essay) -> Color {
        if EssayMetrics.isOver(count, essay) { return Theme.bad }
        return EssayMetrics.progress(count, essay) > 0.85 ? Theme.warn : Theme.good
    }

    static func dot(count: Int, essay: Essay) -> Color {
        if EssayMetrics.isOver(count, essay) { return Theme.bad }
        return count > 0 ? Theme.good : Theme.line
    }
}

/// A thin capsule showing how much of the limit is used.
struct EssayLengthBar: View {
    let count: Int
    let essay: Essay

    var body: some View {
        GeometryReader { proxy in
            Capsule().fill(Theme.raised)
                .overlay(alignment: .leading) {
                    Capsule()
                        .fill(EssayLengthTone.color(count: count, essay: essay))
                        .frame(width: proxy.size.width * EssayMetrics.progress(count, essay))
                }
        }
        .frame(height: 4)
        .motion(value: count)
        .accessibilityHidden(true)
    }
}

/// One essay in the list.
struct EssayRow: View {
    let essay: Essay
    let count: Int

    var group: String?
    var isFinal = false

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.sm) {
            if isFinal {
                Image(systemName: "checkmark.circle.fill")
                    .font(.forge(.caption))
                    .foregroundStyle(Theme.ink)
                    .accessibilityLabel("Marked final")
            } else {
                Circle()
                    .fill(EssayLengthTone.dot(count: count, essay: essay))
                    .frame(width: 8, height: 8)
                    .accessibilityHidden(true)
            }
            let short = EssayLabels.sidebarLabel(essay)
            VStack(alignment: .leading, spacing: 6) {
                Text(group.map { "\($0) · \(short.text)" } ?? short.text)
                    .font(.forge(.body))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(3)
                if let tag = short.tag {
                    Text(tag)
                        .font(.forge(.caption))
                        .foregroundStyle(Theme.mute)
                }
                HStack(spacing: Theme.Spacing.xs) {
                    EssayLengthBar(count: count, essay: essay)
                        .frame(maxWidth: 140)
                    Text("\(count) / \(essay.limit)")
                        .font(.forge(.caption, weight: .medium)).monospacedDigit()
                        .foregroundStyle(EssayMetrics.isOver(count, essay) ? Theme.bad : Theme.mute)
                }
            }
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
        .accessibilityValue("\(count) of \(essay.limit) \(EssayMetrics.unitLabel(essay))")
    }
}

/// A tappable section header that expands or collapses a school's essays.
struct EssayGroupHeader: View {
    let group: EssayGroup
    let started: Int
    let isExpanded: Bool
    let unfinished: Bool
    /// Every essay this school requires is marked final.
    var done = false
    let toggle: () -> Void

    var body: some View {
        Button(action: toggle) {
            HStack(spacing: Theme.Spacing.xs) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(group.title)
                        .font(.forge(.subheadline, weight: .semibold))
                        .foregroundStyle(group.kind == .orphan ? Theme.mute : Theme.ink)
                    if let due = group.due {
                        Text("Due \(due.shortDate) · \(due.round)\(group.kind == .school ? "" : " · " + due.school)")
                            .font(.forge(.caption))
                            .foregroundStyle(Theme.mute)
                        if unfinished, let days = ForgeDates.daysUntil(due.date), days < 14 {
                            Badge(text: days == 0 ? "due today" : "\(days)d left", tone: Theme.bad)
                        }
                    } else if let subtitle = group.subtitle {
                        Text(subtitle)
                            .font(.forge(.caption))
                            .foregroundStyle(Theme.mute)
                            .lineLimit(1)
                    }
                }
                
                Spacer(minLength: Theme.Spacing.xs)
                if done {
                    Image(systemName: "checkmark")
                        .font(.forge(.caption, weight: .bold))
                        .foregroundStyle(Theme.good)
                } else {
                    Text("\(started)/\(group.essays.count)")
                        .font(.forge(.caption, weight: .medium)).monospacedDigit()
                        .foregroundStyle(Theme.mute)
                }
                Image(systemName: "chevron.right")
                    .font(.forge(.caption, weight: .semibold))
                    .foregroundStyle(Theme.mute)
                    .rotationEffect(.degrees(isExpanded ? 90 : 0))
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(group.title), \(started) of \(group.essays.count) started\(done ? ", all essays final" : "")")
        .accessibilityValue(group.due.map { "Due \($0.shortDate), \($0.round), \($0.school)" } ?? "")
        .accessibilityHint(isExpanded ? "Collapses the section" : "Expands the section")
    }
}

/// "Saved", "Saving…" or "Not saved", for the list header and editor.
struct EssaySaveStatusLabel: View {
    let state: EssayDraftQueue.SaveState

    var body: some View {
        HStack(spacing: 5) {
            switch state {
            case .saved:
                Image(systemName: "checkmark.circle.fill").foregroundStyle(Theme.good)
                Text("Saved")
            case .saving:
                ProgressView().controlSize(.mini)
                Text("Saving…")
            case .failed:
                Image(systemName: "exclamationmark.circle.fill").foregroundStyle(Theme.bad)
                Text("Not saved")
            }
        }
        .font(.forge(.caption))
        .foregroundStyle(Theme.mute)
        .accessibilityElement(children: .combine)
    }
}

/// The banner shown when drafts haven't reached the server.
struct EssaySaveErrorBanner: View {
    let queue: EssayDraftQueue

    var body: some View {
        if let message = queue.errorMessage {
            let recovery = queue.storageUnavailable
                ? "Keep the app open, or copy your draft."
                : "A copy is kept on this iPhone."
            ErrorBanner(message: "Your latest changes haven't saved. \(recovery) \(message)",
                        retry: { Task { await queue.flush() } })
        } else if queue.storageUnavailable && queue.hasUnsaved {
            ErrorBanner(message: "Draft recovery is unavailable on this iPhone. Keep the app open until your draft saves.")
        }
    }
}
