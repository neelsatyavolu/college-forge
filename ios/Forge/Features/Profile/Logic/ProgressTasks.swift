import Foundation

/// The Progress lists the web shows above the application rows: score sends (ProgressView.jsx), interviews
/// ahead and thank-yous owed (InterestLog.jsx InterviewsAhead) and letters still missing (recommenders.js letterTasks).
enum ProgressTasks {
    // MARK: Score sends

    /// Official score reports planned but not yet ordered, soonest deadline first.
    static func scoreSends(_ apps: [TrackedApplication]) -> [TrackedApplication] {
        apps.filter { $0.testingPlan?.needsScoreSend == true && $0.status != .withdrawn }.sorted(by: byDeadline)
    }

    static func byDeadline(_ a: TrackedApplication, _ b: TrackedApplication) -> Bool {
        let x = a.deadline.isEmpty ? "9999" : a.deadline, y = b.deadline.isEmpty ? "9999" : b.deadline
        return x != y ? x < y : a.name.localizedCompare(b.name) == .orderedAscending
    }

    // MARK: Interviews

    struct Interview: Hashable, Identifiable {
        let appId: String
        let school: String
        let event: InterestEvent
        var id: String { "\(appId):\(event.id)" }
    }

    /// Interviews still ahead (not done, today or later) and done ones with no thank-you yet, each by date and time.
    static func interviews(_ apps: [TrackedApplication], today: String) -> (ahead: [Interview], owed: [Interview]) {
        let all = apps.flatMap { a in a.interest.filter(\.isInterview).map { Interview(appId: a.id, school: a.name, event: $0) } }
        let key = { (r: Interview) in "\(r.event.date) \((r.event.time ?? "").isEmpty ? "99:99" : r.event.time ?? "")" }
        let ahead = all.filter { !$0.event.done && $0.event.date >= today }
        let owed = all.filter(\.event.owesThankYou)
        return (stableSorted(ahead, by: key), stableSorted(owed, by: key))
    }

    /// "3:30 PM" from "15:30", as the web's fmtTime.
    static func time(_ hhmm: String?) -> String {
        let parts = (hhmm ?? "").split(separator: ":").compactMap { Int($0) }
        guard parts.count == 2 else { return "" }
        let (h, m) = (parts[0], parts[1])
        return "\((h + 11) % 12 + 1):\(String(format: "%02d", m)) \(h < 12 ? "AM" : "PM")"
    }

    // MARK: Letters still missing

    enum LetterKind: Int { case nudge = 0, ask, thank }

    struct LetterTask: Hashable, Identifiable {
        let recId: String
        let kind: LetterKind
        /// yyyy-mm-dd, or "" when there's no date.
        let due: String
        let overdue: Bool
        var appId: String?
        let text: String
        var id: String { "\(recId):\(kind.rawValue):\(appId ?? ""):\(due)" }
    }

    private static let askWeeks = 4
    private static let nudgeDays = 10
    private static let closedStages: Set<AppStage> = [.admitted, .denied, .closed]

    /// What the student owes their recommenders, soonest first:
    /// ask (not asked yet; 4 weeks before the earliest assigned deadline), nudge (an assigned school is due within
    /// 10 days and its portal still shows the letter missing), thank (every school shows it received, or it's submitted
    /// and none shows it missing).
    static func letterTasks(_ recs: [Recommendation], apps: [TrackedApplication], today: String) -> [LetterTask] {
        let now = dayNumber(today)
        var tasks: [LetterTask] = []
        for rec in recs where rec.status != .waived {
            let receipts = LetterReceipts.receipts(for: rec, apps: apps, others: recs).map { r in
                let app = apps.first { $0.id == r.appId }
                let deadline = (app?.deadline).flatMap { $0.isEmpty ? nil : $0 } ?? rec.deadline ?? ""
                return (receipt: r, deadline: deadline, closed: app.map { closedStages.contains($0.stage) } ?? false)
            }
            if rec.status == .notAsked {
                let dates = (receipts.map(\.deadline) + [rec.deadline ?? ""]).compactMap(dayNumber)
                let askDay = dates.min().map { $0 - askWeeks * 7 }
                let overdue = askDay.flatMap { d in now.map { d < $0 } } ?? false
                tasks.append(LetterTask(recId: rec.id, kind: .ask, due: askDay.map(isoDay) ?? "", overdue: overdue,
                                        text: "Ask \(rec.name) for a letter"))
                continue
            }
            let open = receipts.filter { !$0.closed }
            for r in open {
                guard r.receipt.state == .missing, let d = dayNumber(r.deadline), let now, d - now <= nudgeDays else { continue }
                tasks.append(LetterTask(recId: rec.id, kind: .nudge, due: r.deadline, overdue: d < now, appId: r.receipt.appId,
                                        text: "\(r.receipt.name) doesn't show \(rec.name)'s letter yet"))
            }
            let allReceived = !open.isEmpty && open.allSatisfy { $0.receipt.state == .received }
            let submittedClean = rec.status == .submitted && !open.contains { $0.receipt.state == .missing }
            if rec.thankYouSent != true && (allReceived || submittedClean) {
                tasks.append(LetterTask(recId: rec.id, kind: .thank, due: "", overdue: false, text: "Send \(rec.name) a thank-you note"))
            }
        }
        return tasks.enumerated().sorted { x, y in
            let a = x.element.due.isEmpty ? "9999" : x.element.due, b = y.element.due.isEmpty ? "9999" : y.element.due
            if a != b { return a < b }
            if x.element.kind != y.element.kind { return x.element.kind.rawValue < y.element.kind.rawValue }
            return x.offset < y.offset
        }.map(\.element)
    }

    // MARK: Helpers

    private static func stableSorted<T>(_ list: [T], by key: (T) -> String) -> [T] {
        list.enumerated().sorted { key($0.element) != key($1.element) ? key($0.element) < key($1.element) : $0.offset < $1.offset }
            .map(\.element)
    }

    private static let utc: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC")!
        return c
    }()

    /// Days since 1970-01-01 for "yyyy-mm-dd", or nil (the web's toDay, in whole days).
    static func dayNumber(_ iso: String) -> Int? {
        guard iso.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil else { return nil }
        let p = iso.split(separator: "-").compactMap { Int($0) }
        guard let date = utc.date(from: DateComponents(year: p[0], month: p[1], day: p[2])) else { return nil }
        return Int((date.timeIntervalSince1970 / 86_400).rounded())
    }

    static func isoDay(_ day: Int) -> String {
        let c = utc.dateComponents([.year, .month, .day], from: Date(timeIntervalSince1970: Double(day) * 86_400))
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
}
