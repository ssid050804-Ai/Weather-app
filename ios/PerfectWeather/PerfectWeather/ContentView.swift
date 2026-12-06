import SwiftUI

struct ContentView: View {
    private var appURL: URL {
        let configured = ProcessInfo.processInfo.environment["PERFECT_WEATHER_URL"]
        // A bundled copy keeps the installed app usable when the phone is
        // disconnected from the Mac. Set PERFECT_WEATHER_URL in Xcode when
        // live Vite hot-reload is desired during development.
        if let configured, !configured.isEmpty, let url = URL(string: configured) {
            return url
        }
        return URL(string: "weather://app/")!
    }

    var body: some View {
        WebView(url: appURL)
            .ignoresSafeArea()
            .background(Color.black)
    }
}

#Preview {
    ContentView()
}
