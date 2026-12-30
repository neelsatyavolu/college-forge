import SwiftUI

/// The date, a greeting by first name, and how many applications are submitted.
struct TodayHero: View {
    let name: String
    let summary: TodayApplications
    let open: (TodayDestination) -> Void
    var now: Date = .now

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(Self.greeting(now: now, name: name))
                .font(.forgeTitle(.largeTitle))
                .foregroundStyle(Theme.ink)
                .accessibilityAddTraits(.isHeader)
            Text(summary.total > 0 ? "\(Self.dateLine(now))\n\(submitted)" : Self.dateLine(now))
                .font(.forge(.subheadline))
                .foregroundStyle(Theme.mute)
            if summary.total == 0 {
                Button("Build your college list") { open(.shortlist) }
                    .buttonStyle(.forgePrimary)
                    .padding(.top, Theme.Spacing.sm)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, Theme.Spacing.xs)
    }

    private var submitted: String {
        "\(summary.submitted) of \(summary.total) \(summary.total == 1 ? "application" : "applications") submitted"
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
