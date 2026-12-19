import SwiftUI

/// Every student at a glance (lib/follower-summary.ts): find or sort them, see what's due across the shown ones
/// in the next two weeks, and tap one to open their dashboard (or a coach's essays view).
struct ParentRosterView: View {
    let students: [ParentStudent]
    @State private var query = ""
    @State private var sort: ParentRosterSort = .attention

    private var shown: [ParentStudent] { ParentRosterSort.shown(students, query: query, by: sort) }

    private var upcoming: [(id: String, who: String, item: DatedItem)] {
        let rows = shown.flatMap { s in s.summary.upcoming.map { (id: s.id, who: Self.firstName(s.name), item: $0) } }
        // Stable, like the web's sort: same-day items keep the roster's order.
        return rows.enumerated().sorted { a, b in
            a.element.item.date != b.element.item.date ? a.element.item.date < b.element.item.date : a.offset < b.offset
        }.map(\.element)
    }

    private var late: Int { students.reduce(0) { $0 + $1.summary.overdue } }

    var body: some View {
        List {
            Section {
                Text(header).font(.forgeSans(.subheadline).monospacedDigit()).foregroundStyle(Theme.body)
            }
            Section {
                ForEach(shown) { student in
                    NavigationLink(value: student.id) { ParentRosterRow(student: student, nextIn: student.summary.next.map { Self.relative($0.date) }) }
                }
                if shown.isEmpty { Text("No student matches “\(query)”.").foregroundStyle(Theme.muted) }
            } header: {
                Text(shown.count == students.count ? "Students" : "Students · \(shown.count) of \(students.count)")
            }
            if !upcoming.isEmpty {
                Section {
                    ForEach(Array(upcoming.prefix(12).enumerated()), id: \.offset) { _, row in
                        NavigationLink(value: row.id) { upcomingRow(row) }
                    }
                } header: {
                    Text("Next two weeks · \(upcoming.count)")
                } footer: {
                    if upcoming.count > 12 { Text("And \(upcoming.count - 12) more. Open a student to see them all.") }
                }
            }
        }
        .listStyle(.insetGrouped)
        .forgeScreenBackground()
        .searchable(text: $query, prompt: "Find a student")
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Menu {
                    Picker("Sort", selection: $sort) {
                        ForEach(ParentRosterSort.allCases) { Text($0.label).tag($0) }
                    }
                } label: {
                    Label("Sort", systemImage: "arrow.up.arrow.down")
                }
            }
        }
        .navigationDestination(for: String.self) { id in
            if let student = students.first(where: { $0.id == id }) {
                ParentStudentView(student: student)
                    .navigationTitle(Self.firstName(student.name))
                    .navigationBarTitleDisplayMode(.inline)
            }
        }
    }

    private var header: String {
        let count = "\(students.count) students"
        return late == 0 ? count : "\(count) · \(late) past-due application\(late == 1 ? "" : "s")"
    }

    private func upcomingRow(_ row: (id: String, who: String, item: DatedItem)) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.sm) {
            VStack(alignment: .leading, spacing: 2) {
                Text(row.who).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
                Text(row.item.title).font(.forgeSans(.subheadline)).foregroundStyle(Theme.muted)
            }
            Spacer()
            Text(Self.relative(row.item.date)).font(.forgeSans(.subheadline).monospacedDigit()).foregroundStyle(Theme.body)
        }
    }

    static func firstName(_ name: String) -> String { name.split(separator: " ").first.map(String.init) ?? name }

    /// "today", "tomorrow", "in 5d" or "3d late" for a yyyy-mm-dd date.
    static func relative(_ date: String) -> String {
        guard let n = ForgeDates.daysUntil(date) else { return date }
        switch n {
        case 0: return "today"
        case 1: return "tomorrow"
        case ..<0: return "\(-n)d late"
        default: return "in \(n)d"
        }
    }
}

/// One followed student: a coach's essays view or the level-cut dashboard. The level is part of the identity:
/// a student lowering it must not leave the old data on screen.
struct ParentStudentView: View {
    let student: ParentStudent

    var body: some View {
        if student.isCoach {
            ParentCoachEssaysView(studentID: student.id).id("\(student.id)|coach")
        } else {
            ParentDashboardView(studentID: student.id).id("\(student.id)|\(student.level)")
        }
    }
}

private struct ParentRosterRow: View {
    let student: ParentStudent
    let nextIn: String?

    var body: some View {
        let m = student.summary
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            HStack(alignment: .firstTextBaseline) {
                Text(student.name).font(.forgeSans(.body).weight(.medium)).foregroundStyle(Theme.ink)
                Spacer()
                Text(counts).font(.forgeSans(.subheadline).monospacedDigit()).foregroundStyle(Theme.muted)
            }
            Text([student.cycle, student.roleLabel, student.levelLabel].filter { !$0.isEmpty }.joined(separator: " · "))
                .font(.forgeSans(.subheadline)).foregroundStyle(Theme.muted)
            if let next = m.next, let nextIn {
                Text("\(nextIn) · \(next.title)").font(.forgeSans(.subheadline)).foregroundStyle(Theme.body).lineLimit(1)
            } else if !student.isCoach {
                Text("No upcoming dates").font(.forgeSans(.subheadline)).foregroundStyle(Theme.muted)
            }
            if m.overdue + m.dueSoon + m.flags > 0 {
                HStack(spacing: Theme.Spacing.xs) {
                    if m.overdue > 0 { Badge(text: "\(m.overdue) late", tone: Theme.danger) }
                    if m.dueSoon > 0 { Badge(text: "\(m.dueSoon) due soon", tone: Theme.amber) }
                    if m.flags > 0 { Badge(text: m.flags == 1 ? "1 flag" : "\(m.flags) flags", tone: Theme.coral) }
                }
            }
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
    }

    private var counts: String {
        let m = student.summary
        if student.isCoach { return "Essays" }
        return "\(m.submitted)/\(m.applications) sent" + (m.decisions > 0 ? " · \(m.decisions) decided" : "")
    }
}
