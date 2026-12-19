import SwiftUI

/// One college's Kickstart figures (KickstartList.tsx Measures and SubSchools): each measure, its weight,
/// where it came from, and the schools inside ranked on their own.
struct KickstartDetailView: View {
    let route: KickstartDetailRoute

    private var college: KickstartCollege { route.college }
    private var total: Double {
        let sum = route.weights.values.reduce(0, +)
        return sum > 0 ? sum : 100
    }
    private var cards: [String] {
        Kickstart.measures.filter { route.used.contains($0) || (route.shown.contains($0) && college.measures[$0] != nil) }
    }

    var body: some View {
        List {
            Section {
                HStack(alignment: .firstTextBaseline) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("#\(college.rank)").font(.forgeNumber(.largeTitle, weight: .semibold)).foregroundStyle(Theme.ink)
                        if let range = Kickstart.range(college.range) {
                            Text("Likely range \(range)").font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
                        }
                    }
                    Spacer()
                    Text(Kickstart.place(college)).font(.forgeSans(.subheadline)).foregroundStyle(Theme.muted)
                }
                RankingsScoreBar(score: Kickstart.round(college.score))
            }
            ForEach(cards, id: \.self) { measure in
                KickstartMeasureSection(measure: measure, figure: college.measures[measure], weight: weight(measure))
            }
            if !college.schools.isEmpty {
                Section {
                    ForEach(college.schools, id: \.name) { school in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(school.name).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
                            Text(schoolLine(school)).font(.forgeNumber(.caption)).foregroundStyle(Theme.muted)
                        }
                    }
                } header: {
                    Text("Schools inside")
                } footer: {
                    Text("Each school shows the rank it would hold among the colleges on this list.")
                }
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle(college.name)
        .navigationBarTitleDisplayMode(.inline)
        .forgeScreenBackground()
    }

    /// "32% of score", or nil when the measure isn't scored.
    private func weight(_ measure: String) -> String? {
        guard route.used.contains(measure) else { return nil }
        return "\(Kickstart.round(100 * (route.weights[measure] ?? 0) / total))% of score"
    }

    private func schoolLine(_ school: KickstartSchool) -> String {
        var line = "#\(school.rank)"
        if let range = Kickstart.range(school.range) { line += " (\(range))" }
        line += " · outcomes \(Kickstart.percent(school.measures["outcome"]?.value))"
        if let internship = school.measures["internship"] { line += " · internships \(Kickstart.percent(internship.value))" }
        return line
    }
}

private struct KickstartMeasureSection: View {
    let measure: String
    let figure: KickstartFigure?
    /// "32% of score"; nil for a measure shown but not scored.
    let weight: String?

    var body: some View {
        let label = Kickstart.label(measure)
        Section {
            VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                HStack(alignment: .firstTextBaseline) {
                    Text(label.title).font(.forgeSans(.subheadline).weight(.semibold)).foregroundStyle(Theme.ink)
                    Spacer()
                    Text(weight ?? "Not scored").font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
                }
                Text(Kickstart.show(measure, figure)).font(.forgeNumber(.title2, weight: .semibold)).foregroundStyle(Theme.ink)
                Text(label.about).font(.forgeSans(.footnote)).foregroundStyle(Theme.body)
                ForEach(notes, id: \.self) { Text($0).font(.forgeSans(.caption)).foregroundStyle(Theme.muted) }
                if let figure, weight != nil, figure.estimated != true, let z = figure.z {
                    let p = Kickstart.percentile(z)
                    ProgressView(value: Double(p), total: 100)
                        .tint(Theme.accent)
                        .accessibilityLabel("Better than about \(p)% of the colleges here")
                }
                if let link = figure?.url.flatMap(URL.init(string:)), link.scheme == "https" {
                    Link("Source", destination: link).font(.forgeSans(.caption).weight(.semibold)).foregroundStyle(Theme.accent)
                }
            }
            .padding(.vertical, Theme.Spacing.xxs)
        }
    }

    private var notes: [String] {
        guard let figure else {
            return ["No figure that meets the rules, so this counts toward the score only through the other measures."]
        }
        var out: [String] = []
        if figure.estimated == true {
            out.append("Not published in a usable form, so this is the average of the colleges that publish it, with a wider rank range.")
        }
        if figure.partial == true {
            out.append("Published, but without a stated reporting rate or a 1–12 month window, so it counts for less.")
        }
        if let year = figure.classYear {
            var line = "Class of \(year)"
            if let months = figure.windowMonths { line += ", \(months) months out" }
            if let rate = figure.knowledgeRate, rate > 0 { line += ", \(Kickstart.percent(rate)) reporting" }
            out.append(line)
        }
        return out
    }
}
