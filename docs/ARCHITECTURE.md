# Code walkthrough

## Real Wi-Fi path

`integrations/firmware/collector/collector.ino` is the actual Arduino firmware entry point, with readable pin/timing settings in `config.h` and flash commits in `storage.h`. It produces version-1 measured Wi-Fi scan records, separate from all hypothetical app data. See [hardware setup](HARDWARE_SETUP.md) for the wiring assumptions and compile/field-test boundary.

`pipeline/capture_wifi.py` obtains a counted USB dump without deleting device data. `wifi_records.py` validates/deduplicates it; `export_wifi.py` creates CSV/GeoJSON, preserving no-fix/no-AP states rather than inventing values. `app/field.html`, `field-view.js`, and `measured-data.js` provide the isolated measured-data view. That view plots GPS observations, not a guessed satellite registration. Cellular is deferred with its own future schema.

## Hypothetical app path

Start with `app/main.js`. It creates shared state, connects the feature modules, and calls `initializeApp()`. Feature modules receive state and a refresh callback rather than importing one another. No dependencies or external map services are required.

## File guide

| File | Responsibility |
|---|---|
| `app/main.js` | App startup, module wiring and reset action |
| `app/state.js` | Workspace state, localStorage, filtered rows and location averages |
| `app/model.js` | Pure data generation, validation, classification, fusion and CSV encoding |
| `app/campus.js` | Satellite metadata, default pin coordinates and image geometry |
| `app/coverage-view.js` | Statistics, location list/detail, editing, network filters and readings table |
| `app/map-renderer.js` | Satellite uploads, heat interpolation, pins, click placement and canvas rendering |
| `app/survey.js` | Simulation timer, persistent offline queue, event log and device status |
| `app/data-actions.js` | JSON import, CSV/JSON/PNG exports, reports and fusion controls |
| `app/navigation.js` | View switching and page headings |
| `app/roadmap.js` | Future-feature descriptions |
| `app/dom.js` | DOM selection, HTML escaping, notifications and downloads |
| `app/index.html` | Static markup for the four views |
| `app/style.css` | Layout, component styles and responsive rules |
| `server.mjs` | Loopback-only static development server |
| `pipeline/fuse.py` | Standalone Python CSV fusion command |

## Following a change through the code

When a session or network changes, `coverage-view.js` updates the state and calls `refreshWorkspace()` in `main.js`. That refreshes the summaries, canvases and survey status. `sessionRows()` and `locationReading()` in `state.js` keep these views on the same filtering rules.

When a pin moves, `handleMapClick()` in `map-renderer.js` moves its sample cluster, calls `saveWorkspace()`, then requests the same refresh. `data-actions.js` validates a complete imported workspace before replacing the state. The storage key and version-1 JSON/CSV contracts remain unchanged.

## Data and maps

`app/model.js` contains deterministic demo generation, import validation, signal classification, CSV escaping and timestamp matching. Separate Wi-Fi and cellular arrays contain three network readings per row. Every row carries `source: hypothetical`. There are 8 locations × 6 samples × 2 sessions = 96 pairs by default. Added locations generate their own clusters.

Coordinates `x/y` range from 0 to 1 across the image. Moving a location moves its samples by the same offset. `drawHeatSurface()` in `map-renderer.js` applies inverse-distance weighting with a short distance fade. `paintCanvas()` combines the background, heat surface, labeled pins and disclosure. It is an illustrative surface, not a radio propagation model. Distances account for the image aspect ratio. Areas further than 15% of image width from any sample receive no color. Both map and exports disclose synthetic provenance.

The map has Wi-Fi, cellular and side-by-side modes. The network selector chooses independent fictional AP/carrier profiles. Session selection changes the underlying readings and summaries. The selected location shows six sample colors for each network. Averages use the current session/network.

The replay simulates GPS fix, UTC/NTP status, OLED content, button marks and failed uploads. Its persistent queue is localStorage. A flush delivers events to an in-memory demo sink, not a cloud. Replay is intentionally separate from the static dataset to avoid inventing extra survey observations. Counts reset when the browser reloads, but queued events persist.

Fusion chooses the closest cellular timestamp with a configurable tolerance after restricting location and session. Ties select the earlier timestamp. Unmatched Wi-Fi rows remain, with null match. Cellular rows can be reused, as in nearest-asof joins. Real moving-device fusion should additionally reject excessive GPS separation and sensor uncertainty. The Python pipeline applies the same matching rule to exported CSVs, with no Pandas dependency; migrate to `merge_asof` for larger datasets.

## Replacing simulation

1. Implement the ESP8266 and phone adapters, each producing measured records with UTC timestamps and GPS accuracy.
2. Implement authenticated, idempotent cloud ingestion. Keep credentials out of frontend code.
3. Add a measured-data store separate from the demo store. Extend metric handling and validation before accepting real records.
4. Implement geographic calibration and a Leaflet/Folium adapter. Image placement cannot establish GPS coordinates without reference points.
5. Validate paired field walks before describing any dead zone as confirmed.

Cloud and mobile files have numbered TODO markers. The Wi-Fi firmware now has real source and has passed compilation, with physical validation pending. `integrations/future.js` reserves interfaces for dedicated LTE hardware, indoor floors, ML predictions, live viewing and alerts. The roadmap view identifies these as unimplemented.

## Persistence and limits

Locations/readings and replay queue persist in this browser. Export JSON for a portable backup. The bundled SRM satellite image loads on every visit. Custom replacement images are session-only and excluded from JSON. Reupload the same image to restore custom alignment. PNG/report downloads embed the visible image. Canvas dimensions preserve each image's natural aspect ratio. `app/campus.js` records campus anchors and renderer geometry; see `docs/CAMPUS_MAP.md`. Real GPS/Wi-Fi records now have a separate firmware and field-view path, with hardware validation pending. Floor mapping, NTP synchronization, cloud transport, ML and native cellular collection remain unimplemented.
