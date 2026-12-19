import SwiftUI

/// The PDF letter on the whole screen (the web's "Open full screen"), with Share kept and Done to close.
struct FullScreenPDFLetter: View {
    let data: Data
    let school: String
    let shareFile: URL?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            PDFLetter(data: data)
                .ignoresSafeArea(edges: .bottom)
                .navigationTitle("\(school) letter")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
                    if let shareFile {
                        ToolbarItem(placement: .primaryAction) {
                            ShareLink(item: shareFile) { Label("Share", systemImage: "square.and.arrow.up") }
                        }
                    }
                }
        }
    }
}
