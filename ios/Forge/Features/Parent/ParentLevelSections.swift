import SwiftUI

/// Helpers shared by the Standard and Full tabs.
enum ParentLevelSections {
    /// Every essay the student shares, each supplement tagged with its school (as `essays` in ParentDashboard.jsx).
    static func essays(_ data: ParentDashboardData) -> [Essay] {
        guard let set = data.essays else { return [] }
        let schoolName = { (slug: String) in data.colleges?.first { $0.slug == slug }?.name ?? slug }
        let supplements = set.supplements.keys.sorted().flatMap { slug in
            (set.supplements[slug] ?? []).map { essay in
                var tagged = essay
                if (tagged.group ?? "").isEmpty { tagged.group = schoolName(slug) }
                return tagged
            }
        }
        return set.commonApp + supplements
    }

    /// "Yale · Why us?" or just the label.
    static func title(_ essay: Essay) -> String {
        [essay.group ?? "", essay.label].filter { !$0.isEmpty }.joined(separator: " · ")
    }
}

/// List & aid (Standard and Full): the college list, aid forms and letters, and aid forms by school.
struct ParentListAndAidSections: View {
    let data: ParentDashboardData

    var body: some View {
        if let colleges = data.colleges {
            Section(header: SectionTitle("College list · \(colleges.count)")) {
                if colleges.isEmpty { Text("No colleges on the list yet.").foregroundStyle(Theme.mute) }
                ForEach(colleges) { college in
                    ForgeRow(title: college.name.replacingOccurrences(of: "--", with: "–"), subtitle: subtitle(college)) {
                        EmptyView()
                    } trailing: {
                        if let tier = college.tier, !tier.label.isEmpty {
                            Badge(text: tier == .safety ? "Likely" : tier.label, tone: tier.tone)
                        }
                    }
                }
            }
        }

        if let aid = data.financialAid {
            Section(header: SectionTitle("Money and letters")) {
                LabeledContent("FAFSA", value: aid.fafsaStatus.label)
                LabeledContent("CSS Profile", value: aid.cssStatus.label)
                if aid.idocStatus != .notApplicable {
                    LabeledContent("IDOC", value: aid.idocStatus.label)
                }
                ForEach(data.scholarships ?? []) { s in
                    LabeledContent { Text(s.status.label) } label: {
                        Text(s.name)
                        if let amount = s.amount, !amount.isEmpty { Text(amount) }
                    }
                }
                ForEach(data.recommendations ?? []) { r in
                    LabeledContent { Text(r.status.label) } label: {
                        Text("Letter: \(r.name)")
                        if let subject = r.subject, !subject.isEmpty { Text(subject) }
                    }
                }
            }
        }

        if let schools = data.aidBySchool, !schools.isEmpty {
            ParentAidBySchoolSection(schools: schools)
        }
    }

    private func subtitle(_ college: ParentDashboardData.ListedCollege) -> String? {
        let parts = [
            college.location ?? "",
            college.admit.map { $0.isEmpty ? "" : "\($0) admit" } ?? "",
            college.netPrice.map { $0.isEmpty ? "" : "\($0) net" } ?? "",
        ].filter { !$0.isEmpty }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }
}

/// Profile & essays (Full): stats, the profile line, activities, then every essay draft, read-only.
struct ParentProfileSections: View {
    let data: ParentDashboardData

    var body: some View {
        if let profile = data.profile, let applicant = data.applicant {
            Section(header: SectionTitle("Profile")) {
                LabeledContent("GPA (weighted)", value: applicant.gpaWeighted)
                LabeledContent("GPA (unweighted)", value: applicant.gpaUnweighted)
                LabeledContent("SAT", value: applicant.sat)
                LabeledContent("ACT", value: (data.act ?? "").isEmpty ? "Not added" : data.act ?? "")
                let line = [profile.intended, profile.hs, profile.gradYear.isEmpty ? "" : "Class of \(profile.gradYear)"]
                    .filter { !$0.isEmpty }.joined(separator: " · ")
                Text(line.isEmpty ? "No profile details yet." : line).font(.forge(.subheadline)).foregroundStyle(Theme.body)
                ForEach(profile.activities.sorted { $0.rank < $1.rank }, id: \.rank) { activity in
                    HStack(alignment: .firstTextBaseline) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(activity.name).font(.forge(.body, weight: .medium)).foregroundStyle(Theme.ink)
                            if let desc = activity.desc, !desc.isEmpty {
                                Text(desc).font(.forge(.subheadline)).foregroundStyle(Theme.mute)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        let role = (activity.role ?? "").isEmpty ? activity.type : activity.role ?? ""
                        if !role.isEmpty { Text(role).font(.forge(.subheadline)).foregroundStyle(Theme.mute) }
                    }
                }
            }
        }

        if data.essays != nil {
            let essays = ParentLevelSections.essays(data)
            Section(header: SectionTitle("Essays · \(essays.count)")) {
                if essays.isEmpty { Text("No essays yet.").foregroundStyle(Theme.mute) }
                ForEach(essays) { essay in
                    let draft = data.essayDrafts[essay.id] ?? ""
                    NavigationLink {
                        ParentEssayView(essay: essay, draft: draft, notes: (data.notes ?? []).filter { $0.essayId == essay.id })
                    } label: {
                        ForgeRow(title: ParentLevelSections.title(essay), subtitle: "\(essay.length(of: draft))/\(essay.limit) \(essay.unit)") { EmptyView() }
                    }
                }
            }
        }
    }
}
