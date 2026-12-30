import Charts
import SwiftUI

/// Colors and symbols shared by the chart and its legend.
enum ScatterStyle {
    static func color(_ outcome: ScatterOutcome) -> Color {
        switch outcome {
        case .accepted: Theme.good
        case .denied: Theme.bad
        case .waitlisted: Theme.waitlisted
        case .deferred: Theme.warn
        case .other: Theme.mute
        }
    }

    /// Diamond is the student's own marker, so early decision is a square, early action a triangle, the rest circles.
    static func symbol(_ kind: ScatterRoundKind?) -> BasicChartSymbolShape {
        switch kind {
        case .ed: .square
        case .ea: .triangle
        case nil: .circle
        }
    }
}

/// One school's GPA-versus-SAT plot: past applicants coloured by outcome, the platform's average and the student.
struct ScattergramChart: View {
    private let college: CollegeScattergram
    private let student: ScatterStudentMarker?
    private let points: [ScatterPoint]
    private let domain: ScatterChartDomain

    init(college: CollegeScattergram, student: ScatterStudentMarker?) {
        self.college = college
        self.student = student
        points = ScattergramLogic.plotted(college)
        domain = ScattergramLogic.domain(points: points, student: student, gpaMax: college.gpaMax)
    }

    var body: some View {
        Chart {
            if let student {
                RuleMark(x: .value("Your SAT", student.sat))
                    .foregroundStyle(Theme.ink.opacity(0.55))
                    .lineStyle(StrokeStyle(lineWidth: 1.2, dash: [5, 4]))
                RuleMark(y: .value("Your GPA", student.gpa))
                    .foregroundStyle(Theme.ink.opacity(0.55))
                    .lineStyle(StrokeStyle(lineWidth: 1.2, dash: [5, 4]))
            }
            ForEach(Array(points.enumerated()), id: \.offset) { _, point in
                PointMark(x: .value("SAT", point.sat ?? 0), y: .value("GPA", point.gpa ?? 0))
                    .symbol(ScatterStyle.symbol(ScattergramLogic.roundKind(point.round)))
                    .symbolSize(dotSize)
                    .foregroundStyle(ScatterStyle.color(point.result).opacity(0.8))
            }
            if let sat = college.averages.sat, let gpa = college.averages.gpa {
                PointMark(x: .value("Average SAT", sat), y: .value("Average GPA", gpa))
                    .symbol(.plus)
                    .symbolSize(140)
                    .foregroundStyle(Theme.ink)
            }
            if let student {
                PointMark(x: .value("Your SAT", student.sat), y: .value("Your GPA", student.gpa))
                    .symbol(.diamond)
                    .symbolSize(300)
                    .foregroundStyle(Theme.onMark)
                PointMark(x: .value("Your SAT", student.sat), y: .value("Your GPA", student.gpa))
                    .symbol(.diamond)
                    .symbolSize(150)
                    .foregroundStyle(Theme.mark)
            }
        }
        .chartXScale(domain: domain.sat)
        .chartYScale(domain: domain.gpa)
        .chartXAxis {
            AxisMarks(values: domain.satTicks) { _ in
                AxisGridLine().foregroundStyle(Theme.line)
                AxisValueLabel().foregroundStyle(Theme.mute)
            }
        }
        .chartYAxis {
            AxisMarks(position: .leading, values: domain.gpaTicks) { value in
                AxisGridLine().foregroundStyle(Theme.line)
                AxisValueLabel {
                    if let gpa = value.as(Double.self) {
                        Text(gpa, format: .number.precision(.fractionLength(2))).foregroundStyle(Theme.mute)
                    }
                }
            }
        }
        .chartXAxisLabel(position: .bottom, alignment: .center) {
            Text("SAT").font(.forge(.caption2)).foregroundStyle(Theme.mute)
        }
        .frame(height: 240)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(ScattergramLogic.accessibilityLabel(college))
    }

    /// Smaller dots when a school has many applicants, so clusters stay readable.
    private var dotSize: CGFloat { college.n > 200 ? 22 : 34 }
}

/// What the colours and shapes mean.
struct ScattergramLegend: View {
    let hasStudent: Bool
    let source: ScatterPlatform

    var body: some View {
        FlowLayout(spacing: Theme.Spacing.sm) {
            ForEach([ScatterOutcome.accepted, .denied, .waitlisted, .deferred], id: \.self) { outcome in
                item(outcome.rawValue, systemImage: "circle.fill", tint: ScatterStyle.color(outcome))
            }
            item("Early Decision", systemImage: "square.fill", tint: Theme.mute)
            item("Early Action", systemImage: "triangle.fill", tint: Theme.mute)
            item("Regular / other", systemImage: "circle.fill", tint: Theme.mute)
            if hasStudent {
                HStack(spacing: Theme.Spacing.xxs) {
                    Image(systemName: "diamond.fill").font(.system(size: 10, weight: .bold)).foregroundStyle(Theme.mark)
                        .overlay { Image(systemName: "diamond").font(.system(size: 11, weight: .semibold)).foregroundStyle(Theme.ink) }
                    Text("You").font(.forge(.caption, weight: .semibold)).foregroundStyle(Theme.ink)
                }
            }
            item("\(source.name) average", systemImage: "plus", tint: Theme.ink)
        }
        .accessibilityElement(children: .combine)
    }

    private func item(_ title: String, systemImage: String, tint: Color) -> some View {
        HStack(spacing: Theme.Spacing.xxs) {
            Image(systemName: systemImage).font(.system(size: 9, weight: .bold)).foregroundStyle(tint)
            Text(title).font(.forge(.caption)).foregroundStyle(Theme.mute)
        }
    }
}
