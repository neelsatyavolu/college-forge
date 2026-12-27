import SwiftUI

/// Whose schools the List shows.
enum ListRankScope: String, CaseIterable, Identifiable {
    case mine, all
    var id: String { rawValue }
    var title: String { self == .mine ? "My schools" : "All colleges" }
}

/// "List" view: the Forge ranking, for the student's applications or every college.
struct ApplicationsRankList: View {
    let picker: ApplicationsModePicker
    @Environment(WorkspaceStore.self) private var store
    @Environment(ForgeRankingModel.self) private var model
    @AppStorage("forge.rankList.mode") private var mode: ListRankMode = .rank
    @SceneStorage("applications.listScope") private var scope: ListRankScope = .mine
    @State private var query = ""
    @State private var pickingMajors = false

    var body: some View {
        Group {
            if scope == .all {
                list.searchable(text: $query, prompt: "Find a college")
            } else {
                list
            }
        }
        // Reload when schools are added, removed, renamed or change status.
        .task(id: reloadKey) { await model.load(api: store.api) }
        .sheet(isPresented: $pickingMajors) {
            if let response = model.response {
                RankingMajorsSheet(
                    title: "Your majors",
                    note: "Each college is scored on the one of these where it does best.",
                    noneLabel: ForgeRankingFormat.anyMajor,
                    majors: response.majors,
                    selected: response.picks.majors
                ) { try await model.setMajors($0, api: store.api) }
            }
        }
    }

    private var list: some View {
        List {
            Section { picker }
            Section { scopePicker }
            content
        }
        .listStyle(.insetGrouped)
        .listSectionSpacing(.compact)
        .refreshable {
            await store.refresh()
            await model.load(api: store.api)
        }
    }

    private var scopePicker: some View {
        Picker("Schools", selection: $scope) {
            ForEach(ListRankScope.allCases) { Text($0.title).tag($0) }
        }
        .pickerStyle(.segmented)
        .listRowBackground(Color.clear)
        .listRowInsets(EdgeInsets())
        .sensoryFeedback(.selection, trigger: scope)
    }

    @ViewBuilder private var content: some View {
        if let response = model.response {
            options(response)
            if scope == .all {
                RankingAllSection(response: response, query: query)
            } else {
                RankingMineSection(items: ListRankItem.items(response), mode: mode, majorsPrompt: response.majorsPrompt)
            }
        } else if model.error != nil {
            ContentUnavailableView {
                Label("Couldn’t load the ranking", systemImage: "exclamationmark.triangle")
            } description: {
                Text("Check your connection and try again.")
            } actions: {
                Button("Try again") { Task { await model.load(api: store.api) } }
            }
            .listRowBackground(Color.clear)
        } else {
            ProgressView().frame(maxWidth: .infinity).listRowBackground(Color.clear)
        }
    }

    private func options(_ response: ForgeRankingResponse) -> some View {
        Section {
            Button { pickingMajors = true } label: {
                HStack(spacing: Theme.Spacing.xs) {
                    Text("Majors").foregroundStyle(Theme.ink)
                    Spacer()
                    Text(response.majorList(response.picks.majors, none: ForgeRankingFormat.anyMajor))
                        .foregroundStyle(Theme.muted)
                        .multilineTextAlignment(.trailing)
                    Image(systemName: "chevron.right").font(.forgeSans(.footnote).weight(.semibold)).foregroundStyle(Theme.mutedSoft)
                }
                .font(.forgeSans(.body))
            }
            .accessibilityHint("Changes the majors colleges are scored on")
            if scope == .mine, !response.mine.isEmpty {
                Picker("Order", selection: $mode) {
                    ForEach(ListRankMode.allCases) { Text($0.title).tag($0) }
                }
                .font(.forgeSans(.body))
                .tint(Theme.muted)
            }
        } footer: {
            if response.picks.source == "intended" { Text("Taken from the intended major on your profile.") }
        }
    }

    private var reloadKey: [String] {
        store.applications.map { "\($0.id)|\($0.name)|\($0.status.rawValue)|\($0.round)" }
    }
}

/// How the ranking is built, in a line, with the link to the full page.
struct RankingMethodFooter: View {
    let config: AppConfig

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            Text(ForgeRankingFormat.method)
            if let url = config.resolve(ForgeRankingFormat.methodologyPath) {
                Link("How the ranking works", destination: url)
                    .font(.forgeSans(.footnote).weight(.semibold))
                    .foregroundStyle(Theme.accent)
            }
        }
        .padding(.top, Theme.Spacing.xs)
    }
}
