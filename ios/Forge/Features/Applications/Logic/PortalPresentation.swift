import Foundation

/// How a school's portal reads in lists and on its screen. Mirrors portalSummary, PortalLine and PortalChecklist
/// in public/hub/Applications.jsx.
enum PortalPresentation {
    /// Failure codes that mean the saved login needs fixing (public/hub/Applications.jsx PortalLine).
    static let loginProblemCodes: Set<String> = ["signin", "mfa", "sso"]

    /// Shown beside mid-year items the portal lists before Jan 5.
    static let notDueNote = "Not due until Jan 5"

    /// The last check failed because of the login (wrong password, a code or single sign-on). Duo isn't one: the
    /// login is right and only needs a push approved.
    static func isLoginProblem(_ portal: PortalSnapshot?) -> Bool {
        guard let portal, !portal.ok, !portal.duo, let code = portal.code else { return false }
        return loginProblemCodes.contains(code)
    }

    /// The latest check stopped at Duo, so "Verify with Duo" can finish it.
    static func needsDuo(_ app: TrackedApplication) -> Bool {
        guard let portal = app.portal else { return false }
        return portal.ok ? app.lastFailure?.duo == true : portal.duo
    }

    /// What to say after a Duo push, and whether it worked.
    static func duoResult(name: String, checked: TrackedApplication?) -> (ok: Bool, text: String) {
        if let checked, checked.portal?.ok == true, checked.lastFailure == nil {
            return (true, "\(name) verified. Forge remembers it, so later checks skip Duo until \(name) asks again.")
        }
        let reasons = [checked?.lastFailure?.error, checked?.portal?.error].compactMap { $0 }.filter { !$0.isEmpty }
        return (false, "\(name): \(reasons.first ?? "Duo didn’t finish.")")
    }

    /// The failed check's message. For a login problem the service's "Update the login on this school's page"
    /// is dropped, since the screen offers "Update login" itself.
    static func errorText(_ portal: PortalSnapshot) -> String {
        guard isLoginProblem(portal) else { return portal.error }
        return portal.error.replacingOccurrences(
            of: #"\s*Update the login on this school.s page\.?\s*$"#,
            with: "",
            options: [.regularExpression, .caseInsensitive]
        )
    }

    /// "2 of 3 received · mid-year not due yet" when nothing is missing but mid-year items aren't due;
    /// nil otherwise (missing items, or no not-due items, or no good check).
    static func notDueSummary(_ app: TrackedApplication) -> String? {
        guard let portal = app.portal, portal.ok, app.missing.isEmpty, !app.notDueYet.isEmpty else { return nil }
        let required = portal.checklist.filter { !$0.optional }
        return "\(required.filter(\.done).count) of \(required.count) received · mid-year not due yet"
    }

    /// "Senior Grades · not due until Jan 5", one line for every not-due item.
    static func notDueLine(_ items: [String]) -> String? {
        items.isEmpty ? nil : items.joined(separator: ", ") + " · not due until Jan 5"
    }

    /// A portal Forge can check: a saved password, a check on file, or a posted decision.
    /// Schools without one show as "No portal yet" (public/hub/Applications.jsx hasPortal).
    static func hasPortal(_ app: TrackedApplication) -> Bool {
        app.hasSavedPassword || app.portal != nil || app.decision.state == .hidden
    }

    /// The major saved on the school's shortlist entry, or nil when none.
    static func major(for app: TrackedApplication, in colleges: [College]) -> String? {
        guard let slug = app.slug,
              let major = colleges.first(where: { $0.slug == slug })?.major?.trimmingCharacters(in: .whitespacesAndNewlines),
              !major.isEmpty else { return nil }
        return major
    }
}
