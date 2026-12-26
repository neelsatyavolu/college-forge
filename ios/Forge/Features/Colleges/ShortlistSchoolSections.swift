import SwiftUI

// The school page's sections (public/hub/SchoolDetail.jsx): For you, Application, Supplements, Research facts.

/// Major, chances, scores against the school's, likely cost, aid, testing and the high school's scattergram.
struct ShortlistSchoolForYou: View {
    let college: College
    let insights: CollegesSchoolInsights?
    let insightsNote: String?
    let facts: [CollegesResearchFact]
    let cost: CollegesCost?
    let odds: AdmissionOdds?
    let oddsStale: Bool
    let tracked: TrackedApplication?
    let scatter: CollegeScattergram?
    let scatterStudent: ScatterStudentMarker?

    @Environment(WorkspaceStore.self) private var store
    @Environment(Router.self) private var router
    @State private var showsOdds = false

    private func fact(_ key: String) -> CollegesResearchFact? { CollegesSchoolPage.fact(facts, key) }

    var body: some View {
        Section {
            ShortlistSchoolRow(label: "Your major") { major }
            ShortlistSchoolRow(label: "Your chances") { chancesValue }
            if !(insights?.comparisons ?? []).isEmpty || fact("sat_mid50") != nil || fact("act_mid50") != nil || fact("gpa_note") != nil {
                ShortlistSchoolRow(label: "Your scores") { scores }
            }
            if cost != nil || fact("sticker_cost") != nil || college.coa?.isEmpty == false {
                ShortlistSchoolRow(label: "Your likely cost") { costValue }
            }
            let aid = [("Need-based aid", "meets_full_need"), ("CSS Profile", "css_profile"), ("Merit aid", "merit_aid")]
                .compactMap { label, key in fact(key).map { (label, $0) } }
            if !aid.isEmpty {
                ShortlistSchoolRow(label: "Aid") {
                    ForEach(aid, id: \.0) { ShortlistFactText(fact: $0.1, prefix: "\($0.0): ") }
                }
            }
            if tracked?.testingPlan != nil || fact("test_policy") != nil || college.testPolicy?.isEmpty == false {
                ShortlistSchoolRow(label: "Testing") { testing }
            }
            if let scatter, scatter.n > 0 {
                ShortlistSchoolRow(label: "Past applicants from your school") {
                    ScattergramChart(college: scatter, student: scatterStudent)
                    Text(ScattergramLogic.headline(scatter, student: scatterStudent)).font(.forgeSans(.caption)).foregroundStyle(Theme.muted)
                }
            }
        } header: {
            HStack(alignment: .firstTextBaseline) {
                Text("For you")
                Spacer()
                if let insightsNote { Text(insightsNote).font(.forgeSans(.caption)).foregroundStyle(Theme.muted) }
            }
            .textCase(nil)
        }
        .sheet(isPresented: $showsOdds) {
            if let odds { ShortlistOddsSheet(name: college.name, odds: odds) }
        }
    }

    @ViewBuilder private var major: some View {
        let intended = store.workspace.profile.intended.trimmingCharacters(in: .whitespaces)
        if intended.isEmpty {
            Text("— Add your intended major on Profile to see how this school handles it.").foregroundStyle(Theme.muted)
        } else {
            let fit = insights?.major
            let applying = college.major.map { $0.isEmpty || $0 == intended ? "" : " · applying to \($0)" } ?? ""
            Text("\(Text(intended).fontWeight(.semibold).foregroundStyle(Theme.ink))\(Text(applying).foregroundStyle(Theme.muted))")
            if fit?.offered == true { Text("Forge’s career data shows graduates in this major here.") }
            if fit?.offered == false { Text("Forge’s career data shows no graduates in a matching major here. Check the school’s program list.") }
            ForEach(fit?.switching ?? [], id: \.self) { item in
                HStack(spacing: Theme.Spacing.xs) {
                    Text("Getting into \(item.major) after you enroll:")
                    Badge(text: item.label, tone: item.level >= 3 ? Theme.coral : item.level >= 2 ? Theme.amber : Theme.success)
                }
            }
            if fit?.offered == true, fit?.checked == false {
                Text("Switching rules for this school haven’t been checked.").foregroundStyle(Theme.muted)
            }
            if let note = fact("major_notes") { ShortlistFactText(fact: note) }
        }
    }

    @ViewBuilder private var chancesValue: some View {
        let fit = insights?.fit
        if odds == nil, fit == nil {
            Text("— Estimate your chances from your shortlist.").foregroundStyle(Theme.muted)
        }
        if let odds {
            Button { showsOdds = true } label: {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text("\(odds.percent)% chance").font(.forgeNumber(.subheadline, weight: .semibold)).foregroundStyle(Theme.ink)
                    Text("range \(odds.low)–\(odds.high)%").font(.forgeNumber(.caption, weight: .regular)).foregroundStyle(Theme.muted)
                    Text("Why").font(.forgeSans(.caption).weight(.medium)).foregroundStyle(Theme.accent)
                }
            }
            .buttonStyle(.borderless)
            .accessibilityLabel("\(odds.percent) percent chance, likely range \(odds.low) to \(odds.high) percent. Show why.")
            if oddsStale {
                Text("Estimated before your profile changed").font(.forgeSans(.caption)).foregroundStyle(Theme.amber)
            }
        }
        if let fit, !fit.label.isEmpty {
            let reason = fit.reasons.first.map { " · \($0)" } ?? ""
            Text("Forge’s planning category: \(Text(fit.label).fontWeight(.semibold))\(Text(reason).foregroundStyle(Theme.muted))")
        }
    }

    @ViewBuilder private var scores: some View {
        let rows = insights?.comparisons ?? []
        ForEach(rows, id: \.self) { row in
            let name = row.fromAct ? "ACT (as SAT)" : row.label
            let yours = row.label == "GPA" ? row.yours.formatted(.number.precision(.fractionLength(0...2))) : String(Int(row.yours.rounded()))
            Text("Your \(name) \(Text(yours).fontWeight(.semibold)) is \(CollegesSchoolPage.positionWord(row.position)) the \(row.theirs)")
                .monospacedDigit()
        }
        if let sat = fact("sat_mid50"), !rows.contains(where: { $0.label == "SAT" }) { ShortlistFactText(fact: sat, prefix: "SAT middle 50%: ") }
        if let act = fact("act_mid50") { ShortlistFactText(fact: act, prefix: "ACT middle 50%: ") }
        if let gpa = fact("gpa_note"), !rows.contains(where: { $0.label == "GPA" }) { ShortlistFactText(fact: gpa, prefix: "GPA: ") }
    }

    @ViewBuilder private var costValue: some View {
        if let cost {
            Text("\(Text(cost.text).fontWeight(.semibold).foregroundStyle(Theme.ink))\(Text(CollegesSchoolPage.costLabel(cost)).foregroundStyle(Theme.muted))")
                .monospacedDigit()
            if let source = cost.fact, ExploreLinks.safeURL(source.sourceUrl) != nil || CollegesSchoolPage.cycleTag(source.cycle) != nil {
                ShortlistFactText(fact: CollegesResearchFact(key: source.key, value: "Source", sourceUrl: source.sourceUrl, cycle: source.cycle))
                    .font(.forgeSans(.caption))
            }
            if let budget = cost.budget, let fits = cost.fits {
                Text(fits ? "Within your budget of \(budget)" : "Above your budget of \(budget)")
                    .foregroundStyle(fits ? Theme.success : Theme.coral)
            }
        }
        if let sticker = fact("sticker_cost") {
            ShortlistFactText(fact: sticker, prefix: "Sticker price: ")
        } else if let coa = college.coa, !coa.isEmpty {
            Text("Sticker price: \(coa)").monospacedDigit()
        }
    }

    @ViewBuilder private var testing: some View {
        let policy = fact("test_policy")
        if let tracked, let plan = tracked.testingPlan {
            HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.xs) {
                Badge(text: plan.recommendation.label, tone: Self.adviceTone(plan.recommendation.advice))
                if !plan.recommendation.reason.isEmpty { Text(plan.recommendation.reason) }
            }
            Text("Your plan: \(Text(plan.choice.plan.label).fontWeight(.semibold))")
            Button("Change it on Applications") { router.openApplication(id: tracked.id) }
                .buttonStyle(.borderless)
                .font(.forgeSans(.subheadline))
                .tint(Theme.accent)
            if let policy { ShortlistFactText(fact: policy, prefix: "Policy: ").foregroundStyle(Theme.muted) }
        } else if let policy {
            ShortlistFactText(fact: policy)
        } else if let text = college.testPolicy {
            Text(text)
        }
    }

    static func adviceTone(_ advice: String) -> Color {
        switch advice {
        case "send": Theme.success
        case "your_call": Theme.amber
        case "consider_withholding": Theme.coral
        default: Theme.mutedSoft
        }
    }
}

/// Round and deadlines, aid dates, status, early rounds, interview, demonstrated interest and fee.
struct ShortlistSchoolApplication: View {
    let college: College
    let extras: CollegesSchoolExtras?
    let prefs: CollegesMoneyPrefs
    let facts: [CollegesResearchFact]
    let tracked: TrackedApplication?
    let isTracking: Bool
    let track: () -> Void

    @Environment(Router.self) private var router

    private func fact(_ key: String) -> CollegesResearchFact? { CollegesSchoolPage.fact(facts, key) }

    var body: some View {
        let deadlines = CollegesSchoolPage.deadlines(college, extras: extras)
        let aidGroups = CollegesSchoolPage.aidDeadlineGroups(deadlines, prefs: prefs)
        let plans = (college.plans ?? []).filter { !$0.plan.isEmpty && !$0.rate.isEmpty }
        let logged = tracked?.interestSignal?.logged ?? 0
        Section {
            ShortlistSchoolRow(label: "Round and deadlines") { rounds(CollegesSchoolPage.roundDeadlines(deadlines)) }
            if !aidGroups.isEmpty {
                ShortlistSchoolRow(label: "Aid and scholarship dates") { aidDates(aidGroups) }
            }
            ShortlistSchoolRow(label: "Status") { status }
            if fact("ed_ea_options") != nil || !plans.isEmpty {
                ShortlistSchoolRow(label: "Early rounds") {
                    if let early = fact("ed_ea_options") { ShortlistFactText(fact: early) }
                    if !plans.isEmpty {
                        Text("Admit rate by round: " + plans.map { "\($0.plan) \($0.rate)" }.joined(separator: " · ")).monospacedDigit()
                    }
                }
            }
            if let interview = fact("interview") {
                ShortlistSchoolRow(label: "Interview") { ShortlistFactText(fact: interview) }
            }
            if fact("demonstrated_interest") != nil || logged > 0 {
                ShortlistSchoolRow(label: "Does a visit or email matter here?") {
                    if let interest = fact("demonstrated_interest") { ShortlistFactText(fact: interest) }
                    if logged > 0 { Text("\(logged) logged on Applications").foregroundStyle(Theme.muted).monospacedDigit() }
                }
            }
            if let fee = college.fee, !fee.isEmpty {
                ShortlistSchoolRow(label: "Application fee") { Text(fee).monospacedDigit() }
            }
        } header: {
            Text("Application").textCase(nil)
        }
    }

    @ViewBuilder private func rounds(_ deadlines: [CollegesSchoolDeadline]) -> some View {
        let chosen = CollegesSchoolPage.chosenRound(college)
        if let chosen {
            Text(chosen.label).fontWeight(.semibold).foregroundStyle(Theme.ink)
        } else {
            Text("Round not chosen yet. \(Text("Ask the copilot to pick rounds, or choose one on Applications.").foregroundStyle(Theme.muted))")
        }
        if deadlines.isEmpty {
            Text("No deadlines saved yet.").foregroundStyle(Theme.muted)
        }
        ForEach(deadlines, id: \.self) { d in
            let isChosen = chosen.map { d.plan.trimmingCharacters(in: .whitespaces).lowercased() == $0.plan.lowercased() } ?? false
            HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.xs) {
                Text(d.plan).fontWeight(isChosen ? .semibold : .regular)
                Spacer(minLength: Theme.Spacing.xs)
                if isChosen { Badge(text: "Your round", tone: Theme.accent, showsDot: false) }
                Text(Self.date(d.date) + (d.projectedFrom != nil ? " (est.)" : "")).monospacedDigit().foregroundStyle(Theme.muted)
            }
            .foregroundStyle(isChosen ? Theme.ink : Theme.body)
        }
    }

    @ViewBuilder private func aidDates(_ groups: [(title: String, rows: [CollegesSchoolDeadline])]) -> some View {
        ForEach(groups, id: \.title) { group in
            Text(group.title).font(.forgeSans(.caption).weight(.semibold)).foregroundStyle(Theme.ink)
            ForEach(group.rows, id: \.self) { d in
                let form = CollegesSchoolPage.aidForm(d.plan)
                HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.xs) {
                    VStack(alignment: .leading, spacing: 2) {
                        if let form, form.id != "scholarship", !d.plan.localizedCaseInsensitiveContains(form.form) {
                            Text("\(Text(form.form).fontWeight(.semibold))\(Text(" · \(d.plan)").foregroundStyle(Theme.muted))")
                        } else {
                            Text(form?.id == "scholarship" ? d.plan : form?.form ?? d.plan).fontWeight(.semibold)
                        }
                        if let note = form?.note { Text(note).font(.forgeSans(.caption)).foregroundStyle(Theme.muted) }
                    }
                    Spacer(minLength: Theme.Spacing.xs)
                    Text(Self.date(d.date)).monospacedDigit().foregroundStyle(Theme.muted)
                }
            }
        }
    }

    @ViewBuilder private var status: some View {
        if let tracked {
            HStack(spacing: Theme.Spacing.xs) {
                Text(tracked.statusLabel).fontWeight(.semibold).foregroundStyle(Theme.ink)
                Spacer(minLength: Theme.Spacing.xs)
                Button("Open application") { router.openApplication(id: tracked.id) }
                    .buttonStyle(.borderless)
                    .tint(Theme.accent)
            }
        } else {
            HStack(spacing: Theme.Spacing.xs) {
                Text("Not tracked yet.").foregroundStyle(Theme.muted)
                Spacer(minLength: Theme.Spacing.xs)
                Button(action: track) {
                    if isTracking { ProgressView() } else { Text("Track application") }
                }
                .buttonStyle(.borderless)
                .tint(Theme.accent)
                .disabled(isTracking)
            }
        }
    }

    /// "Nov 1, 2026" for a calendar day; anything else as written.
    static func date(_ iso: String) -> String {
        guard let day = ForgeDates.day(iso), iso.count == 10 else { return iso }
        return day.formatted(.dateTime.month(.abbreviated).day().year())
    }
}

/// The school's supplement prompts with how far each draft is; each opens in Essays.
struct ShortlistSchoolSupplements: View {
    let college: College
    let supplementsNeeded: String?
    let essayStatus: [String: String]

    @Environment(WorkspaceStore.self) private var store
    @Environment(Router.self) private var router

    var body: some View {
        let (skipped, items) = CollegesSchoolPage.supplements(store.workspace, college: college, essayStatus: essayStatus)
        let done = items.filter { $0.status == .final }.count
        Section {
            if supplementsNeeded == "no", items.isEmpty {
                Text("No supplemental essays for this school.").foregroundStyle(Theme.muted)
            } else if skipped {
                Text("You’re not writing supplements for this school. Change that on Essays.").foregroundStyle(Theme.muted)
            } else if items.isEmpty {
                Text("No supplement prompts saved yet. Open Essays to add them, or ask the copilot to look them up.").foregroundStyle(Theme.muted)
            } else {
                ForEach(items) { item in
                    Button { open(item.id) } label: { row(item) }
                        .buttonStyle(.plain)
                }
            }
        } header: {
            Text(items.isEmpty || skipped ? "Supplements" : "Supplements · \(done) of \(items.count) final").textCase(nil)
        }
        .font(.forgeSans(.subheadline))
    }

    private func row(_ item: CollegesSupplementItem) -> some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xxs) {
            HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.xs) {
                Text(item.label).fontWeight(.semibold).foregroundStyle(Theme.ink)
                Badge(text: Self.label(item.status), tone: Self.tone(item.status))
                if !item.required { Text("optional").font(.forgeSans(.caption)).foregroundStyle(Theme.mutedSoft) }
            }
            if !item.prompt.isEmpty {
                Text(item.prompt).foregroundStyle(Theme.body).lineLimit(3)
            }
            HStack {
                Text("\(item.count)\(item.limit > 0 ? " / \(item.limit)" : "") \(item.unit)").monospacedDigit().foregroundStyle(Theme.muted)
                Spacer()
                Text(item.status == .notStarted ? "Start in Essays" : "Open in Essays").foregroundStyle(Theme.accent)
            }
            .font(.forgeSans(.caption))
        }
        .padding(.vertical, 2)
        .contentShape(Rectangle())
    }

    private func open(_ id: String) {
        var path = NavigationPath()
        path.append(EssayRoute(id: id))
        router.essaysPath = path
        router.selectedTab = .essays
    }

    static func label(_ status: CollegesSupplementItem.Status) -> String {
        switch status {
        case .final: "Final"
        case .draft: "Draft"
        case .notStarted: "Not started"
        }
    }

    static func tone(_ status: CollegesSupplementItem.Status) -> Color {
        switch status {
        case .final: Theme.success
        case .draft: Theme.amber
        case .notStarted: Theme.mutedSoft
        }
    }
}

/// Every saved research fact by group, with its source, cycle and third-party flag.
struct ShortlistSchoolResearch: View {
    let research: CollegesResearch?
    let prefs: CollegesMoneyPrefs
    let isLoading: Bool

    var body: some View {
        let groups = CollegesSchoolPage.researchGroups(research?.facts ?? [], prefs: prefs)
        let count = groups.reduce(0) { $0 + $1.rows.count }
        Section {
            if groups.isEmpty {
                Text(isLoading ? "Loading research…" : "No research saved for this school yet. Setup research or the copilot adds sourced facts here.")
                    .font(.forgeSans(.subheadline))
                    .foregroundStyle(Theme.muted)
            } else {
                if research?.needsReview == true {
                    Text("Some facts still need checking.").font(.forgeSans(.subheadline)).foregroundStyle(Theme.coral)
                }
                ForEach(groups) { group in
                    VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                        Text(group.title).font(.forgeSans(.subheadline).weight(.semibold)).foregroundStyle(Theme.ink)
                        ForEach(Array(group.rows.enumerated()), id: \.offset) { _, row in
                            ShortlistSchoolRow(label: row.label) { ShortlistFactText(fact: row.fact) }
                        }
                    }
                    .padding(.vertical, 2)
                }
            }
        } header: {
            HStack(alignment: .firstTextBaseline) {
                Text("Research facts")
                Spacer()
                if count > 0 {
                    Text("\(count) facts" + (research?.checkedAt.isEmpty == false ? " · checked \(research!.checkedAt)" : ""))
                        .font(.forgeSans(.caption))
                        .monospacedDigit()
                        .foregroundStyle(Theme.muted)
                }
            }
            .textCase(nil)
        }
    }
}
