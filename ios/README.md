# Perfect Weather iPhone app

This Xcode project wraps the existing responsive weather web app in a native SwiftUI `WKWebView` shell.

1. Start the web app from the repository root with `npm run dev`.
2. Open `PerfectWeather/PerfectWeather.xcodeproj` in Xcode.
3. Choose an iPhone Simulator and run.

The Debug build loads `http://127.0.0.1:5173/` by default. To use a deployed web URL, add an Xcode scheme environment variable named `PERFECT_WEATHER_URL` with the HTTPS URL before running. The wrapper keeps the existing app UI, responsive phone layout, location search, forecast sheets, journal, and weather data flow intact.
