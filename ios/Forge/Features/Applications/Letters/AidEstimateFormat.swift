import Foundation

/// Words and number formats for the aid estimate, ported from public/hub/AidEstimate.jsx.
enum AidEstimateFormat {
    /// "$12,000", "-$1,500".
    static func money(_ n: Int) -> String {
        (n < 0 ? "-$" : "$") + grouped(abs(n))
    }

    /// An SAI: "12,198", "-1,500".
    static func index(_ n: Int) -> String {
        (n < 0 ? "-" : "") + grouped(abs(n))
    }

    /// "—" for no range, one value when both ends match, else "low to high".
    static func range(_ r: AidRange?, _ format: (Int) -> String = money) -> String {
        guard let r else { return "—" }
        return r.low == r.high ? format(r.low) : "\(format(r.low)) to \(format(r.high))"
    }

    static func pell(_ pell: AidPell?) -> String {
        guard let pell else { return "—" }
        switch pell.eligible {
        case "no": return "Not likely"
        case "maybe": return "Maybe, up to \(money(pell.amount.high))"
        default: return "Likely, \(range(pell.amount))"
        }
    }

    static func pellDetail(_ pell: AidPell?) -> String {
        if let pell, pell.eligible != "no" { return "Federal grant per year, full-time. You don't pay it back." }
        return "Pell goes to families with lower SAIs."
    }

    static func budget(_ cap: Int?) -> String {
        cap.map { "Up to \(money($0))" } ?? "No cap set"
    }

    static func basis(_ basis: String) -> String {
        switch basis {
        case "full_need": "Meets full need"
        case "school_average": "Average at your income"
        case "nonresident": "Out-of-state public"
        default: "No data yet"
        }
    }

    enum Fit: Equatable { case fits, close, over }

    static func fit(_ value: String?) -> (fit: Fit, label: String)? {
        switch value {
        case "yes": (.fits, "Fits budget")
        case "maybe": (.close, "Close to budget")
        case "no": (.over, "Over budget")
        default: nil
        }
    }

    /// The toggle that opens the aid details form.
    static func detailsToggle(given: Int) -> String {
        given > 0 ? "Edit your aid details (\(given) of \(AidDetailField.all.count))" : "Add aid details for a better estimate"
    }

    private static func grouped(_ n: Int) -> String {
        n.formatted(.number.grouping(.automatic).locale(Locale(identifier: "en_US")))
    }
}

/// One question of the aid details form (FIELDS in AidEstimate.jsx). Number fields carry a range; the rest are choices.
struct AidDetailField: Identifiable, Sendable {
    enum Kind: Sendable {
        case number(min: Int, max: Int)
        case choice([(value: String, label: String)])
    }

    let key: String
    let label: String
    let kind: Kind

    var id: String { key }

    private static let yesNoUnsure: [(value: String, label: String)] = [("no", "No"), ("yes", "Yes"), ("unsure", "Not sure")]

    static let all: [AidDetailField] = [
        .init(key: "householdSize", label: "People in your household", kind: .number(min: 1, max: 15)),
        .init(key: "parentStatus", label: "Parents' marital status", kind: .choice([
            ("married", "Married"), ("unmarried_together", "Unmarried, living together"),
            ("divorced_separated", "Divorced or separated"), ("single", "Single"), ("widowed", "Widowed"),
        ])),
        .init(key: "parentsFiledTaxes", label: "Parents filed a 2025 tax return?", kind: .choice([("yes", "Yes"), ("no", "No"), ("unsure", "Not sure")])),
        .init(key: "parentAgi", label: "Parents' 2025 income (AGI), roughly", kind: .number(min: 0, max: 10_000_000)),
        .init(key: "parentAssets", label: "Parents' savings and investments", kind: .choice([
            ("lt10", "Under $10,000"), ("10-50", "$10,000 to $50,000"), ("50-100", "$50,000 to $100,000"),
            ("100-250", "$100,000 to $250,000"), ("250-500", "$250,000 to $500,000"), ("gt500", "Over $500,000"),
        ])),
        .init(key: "benefits", label: "SNAP, SSI, WIC, Medicaid or free lunch?", kind: .choice(yesNoUnsure)),
        .init(key: "studentIncome", label: "Your 2025 earnings", kind: .choice([
            ("lt5", "Under $5,000"), ("5-12", "$5,000 to $12,000"), ("12-20", "$12,000 to $20,000"), ("gt20", "Over $20,000"),
        ])),
        .init(key: "studentSavings", label: "Your savings", kind: .choice([
            ("lt1", "Under $1,000"), ("1-5", "$1,000 to $5,000"), ("5-15", "$5,000 to $15,000"), ("gt15", "Over $15,000"),
        ])),
        .init(key: "inCollege", label: "Family members in college in 2027-28", kind: .number(min: 1, max: 8)),
        .init(key: "homeEquity", label: "Home equity (CSS Profile only)", kind: .choice([
            ("none", "None / we rent"), ("lt100", "Under $100,000"), ("100-250", "$100,000 to $250,000"),
            ("250-500", "$250,000 to $500,000"), ("gt500", "Over $500,000"),
        ])),
        .init(key: "business", label: "Family business or farm?", kind: .choice(yesNoUnsure)),
        .init(key: "independent", label: "Independent student?", kind: .choice(yesNoUnsure)),
    ]
}

/// The form's working copy: every field as text, "" for skipped.
struct AidDetailsDraft: Equatable, Sendable {
    var values: [String: String]

    init(saved: [String: String]) {
        values = Dictionary(uniqueKeysWithValues: AidDetailField.all.map { ($0.key, saved[$0.key] ?? "") })
    }

    subscript(key: String) -> String {
        get { values[key] ?? "" }
        set { values[key] = newValue }
    }

    func isDirty(comparedTo saved: [String: String]) -> Bool {
        AidDetailField.all.contains { self[$0.key] != (saved[$0.key] ?? "") }
    }

    /// A message for the first number outside its range, as the server would reject it.
    var problem: String? {
        for field in AidDetailField.all {
            guard case .number(let min, let max) = field.kind else { continue }
            let text = Self.digits(self[field.key])
            if text.isEmpty { continue }
            guard let n = Double(text), n >= Double(min), n <= Double(max) else {
                return "\(field.label) must be a number from \(min) to \(max)."
            }
        }
        return nil
    }

    /// The `aidProfile` patch: every field, numbers as numbers, skipped ones as null (which clears them).
    var patch: [String: JSONValue] {
        var out: [String: JSONValue] = [:]
        for field in AidDetailField.all {
            let text = self[field.key].trimmingCharacters(in: .whitespaces)
            if text.isEmpty { out[field.key] = .null; continue }
            switch field.kind {
            case .number: out[field.key] = Double(Self.digits(text)).map { .number($0.rounded()) } ?? .string(text)
            case .choice: out[field.key] = .string(text)
            }
        }
        return out
    }

    /// Saved values come back as numbers or strings; the form edits text.
    static func text(of value: JSONValue) -> String? {
        switch value {
        case .string(let s): s
        case .number(let n): n.rounded() == n ? String(Int(n)) : String(n)
        case .bool(let b): String(b)
        default: nil
        }
    }

    /// "$85,000" -> "85000", as the server strips $, commas and spaces.
    private static func digits(_ text: String) -> String {
        text.filter { !"$, ".contains($0) }
    }
}
