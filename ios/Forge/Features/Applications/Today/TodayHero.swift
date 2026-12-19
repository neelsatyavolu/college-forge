import SwiftUI

/// The date, a greeting by first name, and how many applications are submitted.
struct TodayHero: View {
    let name: String
    let summary: TodayApplications
    let open: (TodayDestination) -> Void
    var now: Date = .now

    static let maxBars = 12

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.sm) {
            Label(Self.dateLine(now), systemImage: "sun.horizon")
                .font(.forgeSans(.subheadline).weight(.medium))
                .foregroundStyle(Theme.muted)
            Text(Self.greeting(now: now, name: name))
                .font(.forgeDisplay(.largeTitle))
                .foregroundStyle(Theme.ink)
                .accessibilityAddTraits(.isHeader)
            if summary.total > 0 {
                progress
            } else {
                Button { open(.shortlist) } label: {
                    Label("Build your college list", systemImage: "arrow.right")
                        .labelStyle(TodayTrailingIconLabelStyle())
                }
                .font(.forgeSans(.subheadline).weight(.medium))
                .tint(Theme.accent)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, Theme.Spacing.xs)
    }

    private var progress: some View {
        let bars = min(Self.maxBars, summary.total)
        let filled = Int((Double(summary.submitted) / Double(summary.total) * Double(bars)).rounded())
        return VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            HStack(spacing: 3) {
                ForEach(0..<bars, id: \.self) { i in
                    Capsule()
                        .fill(i < filled ? Theme.accent : Theme.hairline)
                        .frame(height: 6)
                }
            }
            .accessibilityHidden(true)
            let count = Text("\(summary.submitted) of \(summary.total)").font(.forgeNumber(.subheadline, weight: .semibold)).foregroundStyle(Theme.ink)
            Text("\(count) \(summary.total == 1 ? "application" : "applications") submitted")
                .font(.forgeSans(.subheadline))
                .foregroundStyle(Theme.muted)
        }
    }

    /// "Good morning" before noon, "Good afternoon" before 6pm, else "Good evening", with the first name.
    static func greeting(now: Date, name: String, calendar: Calendar = .current) -> String {
        let hour = calendar.component(.hour, from: now)
        let part = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"
        let first = name.split(whereSeparator: \.isWhitespace).first.map(String.init) ?? ""
        return first.isEmpty ? "\(part)." : "\(part), \(first)."
    }

    /// "Saturday, December 19".
    static func dateLine(_ now: Date) -> String {
        now.formatted(.dateTime.weekday(.wide).month(.wide).day().locale(Locale(identifier: "en_US")))
    }
}

/// Title first, icon after it (web's "Build your college list →").
struct TodayTrailingIconLabelStyle: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: Theme.Spacing.xxs) {
            configuration.title
            configuration.icon.imageScale(.small)
        }
    }
}
