import SwiftUI
import WidgetKit

enum WidgetLinks {
    static let applications = URL(string: "collegeforge://tab/applications")!

    static func open(_ item: WidgetItem?) -> URL {
        guard let id = item?.applicationID else { return applications }
        return application(id)
    }

    static func application(_ id: String) -> URL {
        URL(string: "collegeforge://application/\(id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? id)") ?? applications
    }
}

extension WidgetItem {
    var symbol: String {
        switch kind {
        case .decisionPosted: "envelope.badge.fill"
        case .deadline: "calendar.badge.exclamationmark"
        case .followUp: "checklist"
        case .missing: "exclamationmark.triangle.fill"
        case .flag: "flag.fill"
        case .decisionDate: "envelope"
        case .date: "calendar"
        }
    }

    /// The date's color: the warn tone when it needs the student now, muted otherwise.
    var whenTone: Color { tier <= 1 ? Theme.warn : Theme.mute }
}

/// The label at the top of a widget ("Up next").
struct WidgetEyebrow: View {
    let text: String
    var trailing: String?

    var body: some View {
        HStack(spacing: 4) {
            Text(text)
                .font(.forge(.footnote, weight: .medium))
                .foregroundStyle(Theme.mute)
            Spacer(minLength: 4)
            if let trailing {
                Text(trailing)
                    .font(.forge(.caption2, weight: .medium)).monospacedDigit()
                    .foregroundStyle(Theme.mute)
            }
        }
        .widgetAccentable()
    }
}

/// One item as a row: icon, what, which school, and when.
struct WidgetItemRow: View {
    let item: WidgetItem
    let now: Date

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: item.symbol)
                .font(.forge(.caption))
                .foregroundStyle(Theme.mute)
                .frame(width: 16)
            VStack(alignment: .leading, spacing: 1) {
                Text(item.title)
                    .font(.forge(.subheadline, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(1)
                Text(item.detail)
                    .font(.forge(.caption))
                    .foregroundStyle(Theme.mute)
                    .lineLimit(1)
            }
            Spacer(minLength: 6)
            Text(item.headline(now: now))
                .font(.forge(.caption, weight: .medium))
                .foregroundStyle(item.whenTone)
                .lineLimit(1)
                .multilineTextAlignment(.trailing)
        }
    }
}

/// The large first item on Up Next.
struct WidgetLeadItem: View {
    let item: WidgetItem
    let now: Date
    var titleLines = 2

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(item.title)
                .font(.forge(.headline, weight: .semibold))
                .lineLimit(titleLines)
                .minimumScaleFactor(0.85)
                .widgetMarker()
                .padding(.bottom, 3)
            Text(item.headline(now: now))
                .font(.forge(.caption, weight: .semibold))
                .foregroundStyle(item.tier <= 1 ? Theme.warn : Theme.ink)
                .lineLimit(1)
            Text(item.detail)
                .font(.forge(.caption))
                .foregroundStyle(Theme.mute)
                .lineLimit(2)
        }
    }
}

/// What a widget says when there's nothing to draw.
struct WidgetMessage: View {
    let symbol: String
    let title: String
    let detail: String

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Image(systemName: symbol)
                .font(.forge(.title3))
                .foregroundStyle(Theme.ink)
                .padding(.bottom, 2)
            Text(title)
                .font(.forgeTitle(.subheadline))
                .foregroundStyle(Theme.ink)
                .lineLimit(2)
            Text(detail)
                .font(.forge(.caption))
                .foregroundStyle(Theme.mute)
                .lineLimit(3)
        }
        // Grouped in the middle, so a large widget has no gap between the icon and the words.
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

/// Signed out, or signed in with no schools yet. Nil when there's data to show.
struct WidgetGate {
    static func message(_ snapshot: WidgetSnapshot?) -> WidgetMessage? {
        guard let snapshot else {
            return WidgetMessage(symbol: "person.crop.circle", title: "Sign in to Forge", detail: "Your applications show up here once you sign in.")
        }
        if snapshot.apps.isEmpty {
            return WidgetMessage(symbol: "tray", title: "No schools yet", detail: "Add schools in Forge to track them here.")
        }
        return nil
    }
}

extension View {
    /// The highlighter behind a widget's one "this, now". Widgets can't draw it in, so it is always finished.
    @ViewBuilder func widgetMarker(_ isOn: Bool = true) -> some View {
        if isOn {
            foregroundStyle(Theme.onMark)
                .padding(.horizontal, 5)
                .padding(.vertical, 1)
                .background(Theme.mark, in: RoundedRectangle(cornerRadius: 4, style: .continuous))
                .padding(.leading, -1)
        } else {
            self
        }
    }

    /// The page background every Forge widget uses.
    func forgeWidgetBackground() -> some View {
        containerBackground(Theme.canvas, for: .widget)
    }
}
