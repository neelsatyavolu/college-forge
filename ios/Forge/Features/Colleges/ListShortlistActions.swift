import SwiftUI

/// The shortlist header's copilot actions (public/hub/Shortlist.jsx): audit the list against the high school's
/// scattergrams in the copilot chat, or rework it in the setup chat (the revisit interview).
struct ListShortlistActionsSection: View {
    @Environment(Router.self) private var router
    @State private var reworking = false

    var body: some View {
        Section {
            Button {
                router.openApplications(mode: "list")
            } label: {
                Label("See them ranked", systemImage: "list.number")
            }
            Button {
                router.openChat(prompt: Self.scatterAuditPrompt)
            } label: {
                Label("Audit shortlist via scattergrams", systemImage: "chart.dots.scatter")
            }
            Button {
                reworking = true
            } label: {
                Label("Rework my list", systemImage: "bubble.left.and.text.bubble.right")
            }
            .fullScreenCover(isPresented: $reworking) {
                SetupChatView(canCancel: true, revisit: true)
            }
        }
    }

    /// SCATTER_AUDIT_PROMPT, word for word.
    static let scatterAuditPrompt = """
    Audit my shortlist using my high school's scattergrams.
    1. Call get_scattergrams without a school for my saved schools. Look up each school on my list that has no data yet, and any school you suggest adding, with get_scattergrams and its exact name.
    2. Place every school as a reach, target or likely for me from how applicants near my GPA and SAT fared there (accepted of those with a final decision), my school's overall admit rate there, and its early-round results. Say when the sample is too small to tell, and fall back on the published admit rate.
    3. Check the list against my list preferences (size, how ambitious, places, majors, cost) and say whether the balance of reaches, targets and likelies is right.
    4. Recommend where I should apply Early Decision (and ED II or EA if they help), from my school's early-round results and my preferences, with the tradeoff.
    5. Give a concrete plan: which schools to cut, which to swap and for what, and which to add, each backed by my school's scattergram. Don't change my list or profile yet: show me the plan and ask before adding or removing anything.
    Work from get_scattergrams and what you already know about me and my list. Search the web only for a school's published admit rate when my school has no scattergram data for it, and keep the answer to the point.
    """
}
