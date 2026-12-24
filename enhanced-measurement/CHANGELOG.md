# Changelog

Newest first. Every release bumps `manifest.json` and `package.json` together.

## 1.7.4 (2026-12-24)

- Steepest slope past 45 degrees now reads in plain words for regular users: "52° (very steep)" up to 60 degrees, then "78° (cliff)", instead of "78° (over 100%)". Up to 45 degrees it still reads "12.3% (7°)". The profile download (CSV) keeps the exact percent. Help guide wording updated to match.
- Tests: 29.

## 1.7.3 (2026-12-24)

- Steepest slope steeper than 45 degrees now shows the angle first, for example "78° (over 100%)", instead of a percent such as "487.9% (78°)". The math is unchanged: 100% is 45 degrees, so a cliff is over 100%. Up to 100% it still reads "12.3% (7°)". Help guide wording updated to match.
- Tests: 29.

## 1.7.2 (2026-12-23)

- Fixed: opening a measurement for more detail did not take the whole pane when a drawing tool was still on, which is the normal case because the tool stays on after each measurement. Opening the detail now turns the tool off first, so the detail fills the pane every time. A shape that is half drawn is dropped; a vertex edit in progress is kept.
- Tests: 29.

## 1.7.1 (2026-12-23)

- Opening a measurement for more detail now gives it the whole pane. The tool buttons, Display Options, Units & Coordinates and Summary Statistics step aside until you press Back (they stay put while you are drawing or editing).
- Walking time is gone. This is a measuring widget, not a hiking one.
- The grade check line no longer says "failed", which read like an error. It now says how much of the line is steeper than the limit, or that no stretch is.
- Elevation profile: the unit name above the graph no longer sits on top of the highest axis value.
- Tests: 28.

## 1.7.0 (2026-12-23)

- Elevation profile. With **Terrain figures** on, Get terrain now draws a graph of height against distance for a line or an area's outline, the way a trail app does. The line is colored by how steep each stretch is (under 3%, 3 to 8%, 8 to 15%, 15 to 25%, over 25%), with a legend under it.
- Follow it on the map. Move along the graph and a dot marks the same spot on the map, with the distance from the start, the elevation and the slope there. From the keyboard: Tab to the graph, then the left and right arrow keys, Home, End and Escape.
- Slope now reads in plain words. Average slope says uphill or downhill ("22.4% downhill") in place of a minus sign, and steepest slope shows its angle ("437.3% (77°)"), because 100% is 45 degrees and a cliff reads well over 100%.
- New figures: Start to end (the net change, up or down) and Walking time (estimate), which is 12 minutes for each kilometer plus 10 minutes for each 100 meters of climb.
- Elevations are shown in feet or meters to match the measurement, so a line measured in miles no longer shows its elevations in miles.
- Download profile (CSV) saves every reading: distance, elevation, slope and position.
- Nothing new to turn on. All of this is part of the existing Terrain figures setting, which is still off by default.
- Tests: 28 (was 14), covering the profile math, the graph layout, the slope bands, the map position and the download.
- Translations: the new text is English until the next `exb-i18n sync`.

## 1.6.0 (2026-12-23)

- New (off by default): terrain figures. Turn on **Terrain figures (ground length and slope)** under Terrain in the settings, and each measurement's detail view gets a Get terrain button. It reads elevations along the line and shows ground length (following the rise and fall of the land), start and end elevation, lowest and highest point, total climb and drop, average slope and steepest slope. A point shows its elevation. An area follows its outline.
- Optional grade check: set **Grade limit (percent)**, such as 5 for an accessible route, and a line says whether any stretch is steeper and how much of the line is.
- Elevation service: Esri's public world elevation service unless another tiled elevation image service address (https, ending in /ImageServer) is set. Each Get terrain sends the measured line's positions to that service, up to 300 readings.
- Slope is judged over runs of at least 3 meters, so one odd reading cannot report a cliff. Results are only as exact as the elevation data.
- The request can be cancelled: a second Get terrain replaces the first, and closing the widget stops it. Reshaping a measurement clears its figures until Get terrain is pressed again.
- Terrain figures are shown in the detail view only. They are not yet in the CSV, JSON, GeoJSON or PDF exports.
- Help guide: a Terrain section and a troubleshooting line, shown only when the setting is on.
- Ground length is the measurement's own length multiplied by the terrain ratio, so it uses the same length method as the measurement and never reads shorter than it.
- Tests: the widget has its first test suite, 14 tests for the terrain math, the off-by-default setting and the help text. Run from the widget folder with `node --test "tests/*.test.cjs"`.
- Apps already built are unchanged until the setting is turned on.
- Translations: the new text is English until the next `exb-i18n sync`.
- Seen in a running app (EB 1.22, Chrome): Get terrain on a line returned every figure and the grade check with no errors.

## 1.5.7 (2026-12-21)

- Units follow the app language. Map labels, the live readout, the measurement list, the details panel, statistics and the PDF used to show the internal unit id ("meters", "square-meters") in English. Lengths, acres and hectares now use the browser's own unit names ("108 mètres" in French, "108 Meter" in German); square units come from the translation file; custom units keep the label the app author set. Reported by MartinFafard on Esri Community.
- Numbers follow the app language too: "107,62" and "1 234,5" in French instead of "107.62" and "1,234.5".
- CSV export is unchanged (English unit ids, "," thousands and "." decimals), since other programs read it.

## 1.5.6 (2026-12-15)

- Dependencies: `@turf/turf` raised from 7.4.0 to 7.5.1. `package-lock.json` and `pnpm-lock.yaml` both updated. No change to how the widget works. Supersedes Dependabot PR #9.

## 1.5.5 (2026-12-04)

- Security: dompurify (pulled in by jsPDF) raised to 3.5.1 for GHSA-hrxw-jjj6-2g2j (high) and GHSA-qm7q-q8h9-jg8q (medium). Override in `package.json` set to `^3.5.1`; `package-lock.json` and `pnpm-lock.yaml` both updated. Supersedes Dependabot PR #8.

## 1.5.4 (2026-12-04)

### Changed
- Lengths and areas use Esri's geometry operators (`geodeticLengthOperator`, `geodeticAreaOperator`, `lengthOperator`, `areaOperator`) instead of `geometryEngine`, which Esri deprecated in Maps SDK 4.32. Maps in State Plane, UTM or another local projected system still get planar results, as before. Web Mercator and geographic maps still get geodetic results. Each operator loads on its own and the wait is capped at 3 seconds, so a blocked load cannot hang the widget.
- When the operators cannot load (for example the local developer server with WASM blocked), measuring now falls back to turf on longitude/latitude. Before, it returned 0 when `geometryEngine` failed to load.
- Map labels, the live readout while drawing, segment and edge names while reshaping, the undo and delete messages, the module load error and the PDF reports now come from the translation file. In languages outside Latin-1 (for example Chinese, Japanese, Arabic, Russian) the PDF stays in English, because the PDF fonts cannot show those characters. CSV and GeoJSON column names stay in English, since other programs read them.
- Segment and edge names shown while reshaping now use the configured segment and edge prefixes, the same as everywhere else.
- Map popups while the triangle tool is active: the widget now saves the app's popup setting and puts it back afterwards, instead of always turning popups back on. It uses the map component's `popupDisabled` when the map is an `arcgis-map` element, otherwise `view.popupEnabled`, which also works before any popup has opened.

## 1.5.3 (2026-12-04)

Esri developer guidance check for Experience Builder 1.22 (Maps SDK for JavaScript, authentication, accessibility).

- Map navigation can be cancelled. Zoom to measurement, the pan to a pinned segment and the zoom after an import now go through one helper that passes an `AbortSignal` to `view.goTo`, cancels the previous navigation when a new one starts, and cancels any navigation still running when the widget closes. An interrupted navigation is no longer reported as an error; before this, Zoom to measurement had no error handling at all.
- Lat/long conversion loads Esri's project operator (`esri/geometry/operators/projectOperator`) first and only falls back to the older `esri/geometry/projection` module, which Esri is replacing. Results are the same.
- README: Experience Builder 1.22 listed as supported.

## 1.5.2 (2026-12-02)

- Fixed three type-check errors in `src/runtime/widget.tsx` when building against Esri's full jimu-core types. The record list sent to Near Me was inferred with `type: string` instead of the `'selected'` literal that `DataRecordSet` requires. It is now typed as `DataRecordSet[]`. No change in behavior. Reported by Nicholas Cramer (brianmcleer/draw-advanced-widget#12).

## 1.5.1 (2026-11-24)

### Fixed
- **Stop editing** in a measurement's three-dot menu did not stop vertex editing. It restarted the edit on the same shape, so the menu kept saying Stop editing and the blue banner stayed up until Esc was pressed. It now ends the edit and keeps the changes.
- An edit started from a measurement's menu also ends when you click off the shape. Before, the shape was released but the blue "Edit Vertices" banner stayed.
- Ending a vertex edit (Stop editing, the banner button, or Esc) now always keeps the changes.

### Changed
- While editing vertices the banner button reads **Done** instead of Esc, and the hint says how to finish.
- While editing vertices the blue banner now sits just above the Measurements section, next to the measurement being edited, instead of at the top of the widget. Drawing tools still show it at the top by the tool buttons.
- Near Me follows the measurement it was given. After **Set as Near Me location**, reshaping that measurement (vertex edit, segment delete, undo or redo) updates the Near Me location on its own. Choosing Set as Near Me location on another measurement switches to that one.

## 1.5.0 (2026-11-24)

### Added
- Use a measurement as the location for the Near Me widget. Each measurement's three-dot menu (on its card and in its details) has **Set as Near Me location**. Near Me then buffers and searches around that point, line or shape, the same as if a feature had been picked from a popup. The menu item only shows when the app has a Near Me widget.
- It goes through Near Me's own Set location data action, so Near Me opens itself when it sits in a widget controller, and the builder's data action settings for this widget are respected. Near Me still has to be set up to take a location: at least one analysis layer, a search by location (not by current map area), and on the same page as this widget. If it is not, a short message says so.
- Settings, Power Features: **Use a measurement as the Near Me location**. On by default; it carries through the settings XML export and import.
- Help guide: one line in the measurements section and one troubleshooting line, both shown only when the feature is available.

### Notes
- Near Me only accepts features that belong to a data source, so the widget creates a small in-memory data source per geometry type (point, line, shape) the first time a measurement is sent. They are not saved in the app.

## 1.4.3 (2026-11-10)

### Fixed
- Lat/long now works on State Plane maps when the ArcGIS projection engine cannot load, which is the case in the Experience Builder Developer Edition client. Before this, Coordinate Display set to lat/long still showed State Plane X/Y on the point label, in the measurement details and exports, and in the drawing tooltip. The widget now has its own conversion math (`pureProjection.ts`) for 4,527 projected coordinate systems that use Lambert Conformal Conic, Transverse Mercator or Albers Equal Area on GRS 1980 or WGS 1984: every US State Plane zone (NAD83 and its HARN, NSRS2007 and 2011 versions, metres and feet, EPSG and Esri codes), UTM, and most modern national grids. Each one was checked against PROJ to better than a millimetre. No datum shift is applied, so results match WGS 1984 to about two metres.
- Points measured before a conversion was available are converted when they are labelled or exported, instead of staying as X/Y.
- If the older ArcGIS projection module fails to load, the widget now tries its replacement (the project operator) before giving up.

### Notes
- Spatial references outside that list (older datums such as NAD27, or other projection types) still need the ArcGIS projection engine. If it cannot load, they show X/Y as before.

## 1.4.2 (2026-11-09)

### Fixed
- On a map that is not Web Mercator or WGS84 (State Plane, for example), the Esri drawing tooltip kept showing State Plane coordinates even with Coordinate Display set to lat/long. The tooltip's coordinates are now hidden in that case, and a small lat/long readout follows the cursor while a draw tool is active, in the chosen Coordinate Format. It needs the browser's projection engine; if that cannot load, the Esri tooltip keeps its coordinates. Switching Coordinate Display to the map's spatial reference, or turning Show Tooltips off, behaves as before.

## 1.4.1 (2026-11-06)

### Added
- Settings, Units: **Fixed decimal places**. Off by default, so existing apps look the same. Turn it on and Decimal Precision applies to every value. Before this, Decimal Precision only applied to values under 10: values from 10 to 99 got one decimal fewer and values of 100 or more got none, so a precision of 1 could never show one decimal on a 54 foot line or a 1,234 square foot area. It carries through the settings XML export and import.

### Changed
- Offset Labels now also applies to the Distance label on a line. On a two-point line the label runs parallel to the line and sits beside it, so a short line is no longer covered by its own label. On a longer line the label goes on the longest segment, parallel to it, on the opposite side from that segment's own label. This works while drawing a two-point line, after finishing, while a corner is dragged, and after zooming. With Offset Labels off, the label stays centered on the line (or at the middle corner) as before.

## 1.4.0 (2026-10-08)

### Added
- Segment labels on lines and shapes are now offset so the text sits entirely clear of the segment instead of on top of it. On a line the label sits just above the segment; on a shape it sits on the outside of the edge, so labels stay out of small shapes. The label still follows the angle of its segment. The gap is 8 screen pixels and is re-placed when the map stops moving, so it keeps its size after a zoom.
- Display Options: new **Offset Labels** switch, on by default. Turn it off to get the old centered labels back. It rebuilds the segment labels straight away.
- Settings: **Offset Labels on by default** (Segment Label Styling) sets the starting state, and **Show Offset Labels Toggle** (UI Toggle Controls Visibility) hides the switch from end users. Both carry through the settings XML export and import.
- Help guide: one line about Offset Labels in the display options section.

### Changed
- Segment labels now keep their rotation while a corner is being dragged (they used to snap flat until the drag ended).
- Print-ready labels use the same offset when it is on. With it off, the old small print nudge is kept.

## 1.3.1 (2026-10-01)

### Fixed
- The measurements list (header, filter and cards) could go blank while Summary Statistics still counted the measurements. The details pane was left pointing at a measurement that no longer existed, so it rendered nothing and hid the list. The widget now drops a stale details view and shows the list again. It also does this when a measurement is removed by undo, by the Delete key on the map, or by the clear-on-tool-switch setting.

## 1.3.0 (2026-09-30)

### Added
- Delete a segment from a drawn line or shape: each segment row in the measurement details has a trash button. The first or last segment of a line is trimmed off; any other segment loses its far-end corner so the pieces on either side join up. Lines keep at least 2 corners and shapes at least 3 (the button is hidden below that, and while vertices are being edited). Totals, segments and map labels are recalculated, and the change shows an Undo link and works with Ctrl+Z and Ctrl+Y.
- Point at a segment in the details list (or tab to it) to highlight it on the map. Click it to keep it lit, bringing it into view if it is off screen; click again to let go. The highlight clears when the measurement changes or the details close.
- Settings, Power Features: **Highlight a segment on the map** and **Delete segments from drawn lines and shapes**. Both default on, and both carry through the settings XML export and import.
- Help guide: lines for both features, shown only when the switch is on, and a troubleshooting line for a missing trash button.

### Changed
- Vertex editing and segment delete now share one recalculation routine (`recalcMeasurementFromGeometry`). Numbers are unchanged.

## 1.2.5 (2026-09-18)

- Settings: a **Show help guide** option. Turn it off and the question-mark button and the first-run hint both disappear; the guide itself is untouched. Undefined means on, so apps configured before this release keep their help button.

## 1.2.4 (2026-09-18)

- Security: the beacon's session id now falls back to `crypto.getRandomValues` and then to a clock value instead of `Math.random`, which CodeQL flags as insecure randomness (shared beacon 1.1.1). The id only groups one page load's events; it is never a secret or a credential.
- Build: `tsconfig.json` is `jsx: react-jsx` with `jsxImportSource: @emotion/react`, matching the Experience Builder client. ts-loader reads the widget tsconfig, and the previous classic `jsx: react` setting made the settings panel and runtime fail with "Cannot convert undefined or null to object" after a full rebuild. No functional change.

## 1.2.3 (2026-09-18)

- Added: anonymous usage and error telemetry (shared beacon module; off unless the portal publishes an exb-beacon-sink table; telemetry: false in config disables it).

## 1.2.2 (2026-09-17)

- Packaging: the Visual Studio editor shims are no longer in the release zip. `publish.ps1` strips them from a staging copy (`$ReleaseOnlyExclude`) and refuses to zip if any ambient `declare module` of react, jimu or esri survives. The shims stay in the GitHub repo; clone users delete them before building.
- Fixed: Maps SDK 5.x (Experience Builder 1.21) compatibility. Starting the triangle tool no longer throws when view.popup is undefined; popup access is guarded and closePopup() is used when present.

## 1.2.0

### Added
- In-widget help guide (shared pattern): Help button in the header, searchable accordion guide gated on the builder's feature switches, first-run hint stored per browser and widget id.
- `src/runtime/translations/default.ts` with every help string, so the guide can be localized with the rest of the UI.

### Changed
- Visual Studio setup moved to the self-contained mode: `tsconfig.json` no longer extends Esri's `client/tsconfig.json`, and `src/exb-editor-shims.d.ts` replaces `module-shims.d.ts` and `src/emotion-jsx-runtime.d.ts`. `npx tsc -p .` reports 0 errors; the webpack build is unaffected.
- README: Visual Studio troubleshooting section.

## 1.1.0

### Added
- Session persistence (opt-in), live measurement readout in the draw banner, multi-select with bulk delete and export, list sorting, copy-to-clipboard on stats, Power Features settings section.
- `pnpm-lock.yaml` alongside `package-lock.json` for EB 1.21+.
