import SwiftUI

/// Where each deadline and decision date stands between today and the last one.
struct SeasonLineModel: Equatable {
    struct Mark: Equatable, Identifiable {
        let item: TodayItem
        /// Days from today.
        let day: Int
        var id: String { item.key }
    }

    struct Month: Equatable, Identifiable {
        let day: Int
        let label: String
        var id: Int { day }
    }

    /// Dates closer together than a logo is wide share a stack.
    struct Stack: Equatable, Identifiable {
        let day: Int
        var marks: [Mark]
        var id: Int { day }
    }

    static let minDays = 56
    static let maxStack = 4

    let deadlines: [Mark]
    let decisions: [Mark]
    let months: [Month]
    /// Days the line covers.
    let span: Int

    /// Nil when nothing is dated from today on.
    init?(events: [TodayItem], apps: [TrackedApplication] = [], today: String) {
        let marks = (events + Self.ownDeadlines(apps, events: events)).compactMap { item -> Mark? in
            guard item.appID != nil, item.kind == .deadline || item.kind == .decision, item.date >= today,
                  let day = Self.days(from: today, to: item.date) else { return nil }
            return Mark(item: item, day: day)
        }.sorted { $0.item.date < $1.item.date }
        guard let last = marks.map(\.day).max() else { return nil }
        deadlines = marks.filter { $0.item.kind == .deadline }
        decisions = marks.filter { $0.item.kind == .decision }
        span = max(Self.minDays, last + 6)
        months = Self.months(from: today, span: span)
    }

    /// An application's own deadline counts even when its college has no dated round, or is set to another one.
    private static func ownDeadlines(_ apps: [TrackedApplication], events: [TodayItem]) -> [TodayItem] {
        let dated = Set(events.filter { $0.kind == .deadline }.compactMap(\.appID))
        return apps
            .filter { !$0.deadline.isEmpty && !TimelinePlan.isSubmitted($0) && !dated.contains($0.id) }
            .map { TodayItem(key: "\($0.id)/deadline", date: $0.deadline, title: "Application due", destination: .application($0.id),
                             appID: $0.id, school: $0.name, kind: .deadline) }
    }

    static func stacks(_ marks: [Mark], span: Int, width: CGFloat, logo: CGFloat) -> [Stack] {
        guard width > 0 else { return [] }
        let gap = Double((logo + 6) / width) * Double(span)
        return marks.reduce(into: []) { stacks, mark in
            if let last = stacks.last, Double(mark.day - last.day) < gap {
                stacks[stacks.count - 1].marks.append(mark)
            } else {
                stacks.append(Stack(day: mark.day, marks: [mark]))
            }
        }
    }

    private static func days(from: String, to: String) -> Int? {
        guard let a = ForgeDates.day(from), let b = ForgeDates.day(to) else { return nil }
        return Calendar.current.dateComponents([.day], from: a, to: b).day
    }

    private static func months(from today: String, span: Int) -> [Month] {
        guard let start = ForgeDates.day(today) else { return [] }
        let calendar = Calendar.current
        guard let first = calendar.dateInterval(of: .month, for: start)?.end else { return [] }
        return (0...(span / 28 + 1)).compactMap { i in
            guard let date = calendar.date(byAdding: .month, value: i, to: first),
                  let day = calendar.dateComponents([.day], from: calendar.startOfDay(for: start), to: date).day,
                  Double(day) / Double(span) <= 0.98 else { return nil }
            return Month(day: day, label: date.formatted(.dateTime.month(.abbreviated).locale(Locale(identifier: "en_US"))))
        }
    }
}

/// The season line: every deadline and decision date from today to the last one, each college's logo standing on
/// its date. Deadlines stand above the line and decisions hang below it (SeasonLine in public/hub/Today.jsx).
struct SeasonLine: View {
    let model: SeasonLineModel
    let open: (TodayDestination) -> Void
    @Environment(WorkspaceStore.self) private var store
    @State private var width: CGFloat = 0

    private let logo: CGFloat = 28
    private let step: CGFloat = 32

    var body: some View {
        let due = SeasonLineModel.stacks(model.deadlines, span: model.span, width: width, logo: logo)
        let out = SeasonLineModel.stacks(model.decisions, span: model.span, width: width, logo: logo)
        let above = tall(due) * step, below = tall(out) * step
        VStack(alignment: .leading, spacing: Theme.Spacing.sm) {
            ZStack(alignment: .topLeading) {
                Capsule().fill(Theme.lineStrong).frame(height: 2).padding(.horizontal, -logo / 2).offset(y: above + 7)
                ForEach(model.months) { month in
                    Capsule().fill(Theme.lineStrong).frame(width: 2, height: 8).offset(x: x(month.day) - 1, y: above + 4)
                }
                ForEach(labeledMonths) { month in
                    Text(month.label).font(.custom(ForgeFonts.Face.sans.family, fixedSize: 12).weight(.medium)).foregroundStyle(Theme.mute)
                        .fixedSize().frame(width: 0).offset(x: x(month.day), y: above + 17)
                }
                Text("Today").font(.custom(ForgeFonts.Face.sans.family, fixedSize: 12).weight(.semibold)).fixedSize()
                    .highlighted().offset(x: -logo / 2, y: above + 17)
                ForEach(due) { stack($0).frame(height: above, alignment: .bottom).offset(x: x($0.day) - logo / 2) }
                ForEach(out) { stack($0).offset(x: x($0.day) - logo / 2, y: above + 42) }
            }
            .frame(maxWidth: .infinity, alignment: .topLeading)
            .frame(height: above + (below > 0 ? below + 42 : 34), alignment: .top)
            .onGeometryChange(for: CGFloat.self, of: \.size.width) { width = $0 }
            .padding(.horizontal, logo / 2)
            Text(key).font(.forge(.caption)).foregroundStyle(Theme.mute)
        }
        .padding(.horizontal, 14)
        .padding(.top, Theme.Spacing.md)
        .padding(.bottom, 14)
        .background(Theme.plane, in: RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous))
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Your season")
    }

    private var key: String {
        [model.deadlines.isEmpty ? nil : "Above the line: applications due", model.decisions.isEmpty ? nil : "Below: decisions"]
            .compactMap { $0 }.joined(separator: "   ")
    }

    private func x(_ day: Int) -> CGFloat { width * CGFloat(day) / CGFloat(model.span) }

    private func tall(_ stacks: [SeasonLineModel.Stack]) -> CGFloat {
        CGFloat(stacks.map { min(SeasonLineModel.maxStack, $0.marks.count) }.max() ?? 0)
    }

    /// Month names that keep clear of "Today" and of each other.
    private var labeledMonths: [SeasonLineModel.Month] {
        model.months.reduce(into: []) { shown, month in
            let last = shown.last.map { x($0.day) } ?? 8
            if x(month.day) - last >= 44 { shown.append(month) }
        }
    }

    private func stack(_ stack: SeasonLineModel.Stack) -> some View {
        let shown = stack.marks.count > SeasonLineModel.maxStack ? SeasonLineModel.maxStack - 1 : stack.marks.count
        return VStack(spacing: step - logo) {
            ForEach(stack.marks.prefix(shown)) { mark in
                let item = mark.item, school = item.school ?? ""
                Button { open(item.destination) } label: {
                    SchoolLogo(name: school, path: item.appID.flatMap { store.application(id: $0)?.logo }, config: store.config, size: logo)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(school): \(item.title), \(TimelineDates.shortDate(item.date))")
            }
            if stack.marks.count > shown {
                Button { open(.timeline(.dates)) } label: {
                    Text("+\(stack.marks.count - shown)")
                        .font(.custom(ForgeFonts.Face.sans.family, fixedSize: 12).weight(.semibold))
                        .foregroundStyle(Theme.body)
                        .frame(width: logo, height: logo)
                        .background(Theme.raised, in: RoundedRectangle(cornerRadius: Theme.Radius.logo, style: .continuous))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(stack.marks.count - shown) more dates")
            }
        }
    }
}
