# Perfect Weather

Rebuilt September 12, 2026; redesigned September 13 with five newly generated panoramic landscapes and a responsive ivory interface. This is a new working implementation, not a recovered copy of the missing original source.

## Run

Requires Node.js 22.12+ and npm. Run `npm install`, then `npm run dev` in this folder. Open http://localhost:5173. Keep the terminal running; Ctrl+C stops both services. Ports 5173 and 8080 must be free.

`npm test` checks weather normalization, caching, errors, conversions and scene selection. `npm run build` type-checks and builds the frontend.

Weather and location search require internet access. By default, data is from Open-Meteo Best Match with land-grid selection; optional air quality is from CAMS via Open-Meteo. To use OpenWeather One Call 3.0 server-side, copy `.env.example` to `.env`, set `OPENWEATHER_API_KEY`, and restart `npm run dev`. OpenWeather failures or plans without One Call access automatically fall back to Open-Meteo. Forecast refreshes every five minutes, while the Refresh button requests a new upstream reading. Provider failures display errors, cached responses are explicitly marked stale, and current-weather fallback expires after fifteen minutes. This is modelled weather, not a physical local sensor feed, so no forecast can honestly be guaranteed 100% accurate.

Water-hazard status uses the official NDMA SACHET location-wise disaster alert service, which integrates Indian warning agencies including IMD, CWC and INCOIS. Confirmed Indian locations are checked every minute for active local cyclone, tsunami, flood, storm-surge, coastal, cloudburst and heavy-rain alerts. A green sign means no active official local alert was found at the displayed check time; it is not an absolute safety guarantee. Unknown-country, incomplete, unsupported or unavailable checks are shown as Not verified.

Saved cities, units and motion preferences are stored only in this browser. Open Find a place (or press Command/Ctrl+K) to search; arrow keys and Enter select a result. Geolocation is requested only when you choose Use my current location. Each day in the weekly outlook expands its precipitation and wind details.

Spring, summer, autumn, winter and rain previews change the artwork, never the forecast. Artwork is displayed at its original aspect ratio without cropping. Automatic seasons use meteorological seasons and the location's hemisphere; precipitation takes priority. The atmospheric effects include moving clouds, mist, foliage, water shimmer and seasonal particles. Motion can be paused and defaults off for reduced-motion preferences. Rendering pauses when the scene leaves the viewport.

New artwork is in public/images/landscapes; PROMPTS.md records the complete prompts. Built-in image generation created the assets, then JPEG conversion optimized their size without cropping. Original PNGs remain in the Codex generated-images directory. Previous artwork is retained in public/images for recovery.
