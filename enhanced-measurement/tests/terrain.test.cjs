'use strict'
// Terrain figures: the off-by-default setting, where samples are taken, and the
// ground length, slope and grade check worked out from them.
// Run from the widget folder:   node --test "tests/*.test.cjs"
const test = require('node:test')
const assert = require('node:assert/strict')
const { loadTs, readText, makeT } = require('./helpers/load.cjs')

const tr = loadTs('runtime/terrain.ts')
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`)

test('off unless enabled is exactly true; the shipped config leaves it off', () => {
  for (const cfg of [undefined, null, {}, { enabled: false }, { enabled: 'true' }, { enabled: 1 }, { elevationUrl: 'https://x/ImageServer' }]) {
    assert.equal(tr.terrainEnabled(cfg), false, JSON.stringify(cfg))
  }
  assert.equal(tr.terrainEnabled({ enabled: true }), true)
  const shipped = JSON.parse(readText('config.json'))
  assert.equal(shipped.enableTerrain, undefined)
  assert.equal(tr.terrainEnabled({ enabled: shipped.enableTerrain }), false)
  // The widget and the settings panel both accept only true.
  assert.match(readText('src/runtime/widget.tsx'), /enabled: config\.enableTerrain/)
  assert.match(readText('src/setting/setting.tsx'), /config\?\.enableTerrain === true/)
})

test('elevation address: https image services only, anything else falls back to the world service', () => {
  assert.equal(tr.elevationUrl(undefined), tr.DEFAULT_ELEVATION_URL)
  assert.equal(tr.elevationUrl({ elevationUrl: '' }), tr.DEFAULT_ELEVATION_URL)
  assert.equal(tr.elevationUrl({ elevationUrl: 'https://gis.example.org/arcgis/rest/services/Dem/ImageServer/' }), 'https://gis.example.org/arcgis/rest/services/Dem/ImageServer')
  for (const bad of ['http://gis.example.org/arcgis/rest/services/Dem/ImageServer', 'javascript:alert(1)', 'https://gis.example.org/arcgis/rest/services/Dem/MapServer', 'https://x y/ImageServer']) {
    assert.equal(tr.elevationUrl({ elevationUrl: bad }), tr.DEFAULT_ELEVATION_URL, bad)
  }
})

test('grade limit: positive numbers only', () => {
  assert.equal(tr.gradeLimit(undefined), 0)
  assert.equal(tr.gradeLimit({ gradeLimitPercent: 0 }), 0)
  assert.equal(tr.gradeLimit({ gradeLimitPercent: -5 }), 0)
  assert.equal(tr.gradeLimit({ gradeLimitPercent: 'x' }), 0)
  assert.equal(tr.gradeLimit({ gradeLimitPercent: 5 }), 5)
  assert.equal(tr.gradeLimit({ gradeLimitPercent: 8.33 }), 8.33)
})

test('haversine: one degree of latitude is about 111.2 km', () => {
  near(tr.haversine([0, 0], [0, 1]), 111195, 5)
  assert.equal(tr.haversine([-108.5, 39.06], [-108.5, 39.06]), 0)
})

test('pathOf: lines, polygon outer rings, points and the segment fallback', () => {
  assert.deepEqual(tr.pathOf({ geojson: { type: 'Feature', geometry: { type: 'LineString', coordinates: [[1, 2], [3, 4]] } } }), [[1, 2], [3, 4]])
  assert.deepEqual(tr.pathOf({ geojson: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]], [[9, 9]]] } }), [[0, 0], [1, 0], [1, 1], [0, 0]])
  assert.deepEqual(tr.pathOf({ type: 'point', coordinates: { lat: 39, lon: -108 } }), [[-108, 39]])
  assert.deepEqual(tr.pathOf({ segments: [{ startPoint: { lon: 1, lat: 2 }, endPoint: { lon: 3, lat: 4 } }, { startPoint: { lon: 3, lat: 4 }, endPoint: { lon: 5, lat: 6 } }] }), [[1, 2], [3, 4], [5, 6]])
  assert.deepEqual(tr.pathOf({}), [])
  assert.deepEqual(tr.pathOf({ geojson: { type: 'LineString', coordinates: [[1, 2], ['x', 4], null] } }), [[1, 2]])
})

test('samplePositions: vertices are kept, gaps are filled, the count is capped', () => {
  const path = [[-108.5, 39.0], [-108.5, 39.001], [-108.499, 39.001]] // about 111 m then 86 m
  const s = tr.samplePositions(path, 10)
  assert.ok(s.length > 15 && s.length < 30, String(s.length))
  assert.equal(s[0].distance, 0)
  near(s[s.length - 1].distance, tr.haversine(path[0], path[1]) + tr.haversine(path[1], path[2]), 1e-6)
  for (const v of path) assert.ok(s.some(p => Math.abs(p.lon - v[0]) < 1e-12 && Math.abs(p.lat - v[1]) < 1e-12), 'vertex kept')
  for (let i = 1; i < s.length; i++) assert.ok(s[i].distance > s[i - 1].distance)
  const long = tr.samplePositions([[-108.5, 39.0], [-107.5, 39.0]], 10) // about 86 km
  assert.ok(long.length <= tr.MAX_SAMPLES, String(long.length))
  assert.ok(long.length > tr.MAX_SAMPLES / 2)
  assert.equal(tr.samplePositions([[1, 2]]).length, 1)
  assert.deepEqual(tr.samplePositions([]), [])
  const many = Array.from({ length: 400 }, (_, i) => [-108.5 + i * 1e-5, 39])
  assert.equal(tr.samplePositions(many, 10).length, 400) // more vertices than the cap: vertices only
})

test('terrainStats: a steady 10 percent climb', () => {
  const samples = Array.from({ length: 11 }, (_, i) => ({ distance: i * 10, elevation: 1400 + i }))
  const st = tr.terrainStats(samples)
  assert.equal(st.mapLength, 100)
  near(st.groundLength, Math.sqrt(100 * 100 + 10 * 10), 1e-9)
  assert.ok(st.groundLength >= st.mapLength)
  assert.equal(st.startElevation, 1400); assert.equal(st.endElevation, 1410)
  assert.equal(st.minElevation, 1400); assert.equal(st.maxElevation, 1410)
  assert.equal(st.climb, 10); assert.equal(st.drop, 0)
  near(st.averageSlopePercent, 10); near(st.steepestSlopePercent, 10)
  assert.equal(st.grade, undefined)
})

test('terrainStats: up and over a hill, downhill average is negative', () => {
  const st = tr.terrainStats([{ distance: 0, elevation: 100 }, { distance: 50, elevation: 110 }, { distance: 100, elevation: 95 }])
  assert.equal(st.climb, 10); assert.equal(st.drop, 15)
  near(st.averageSlopePercent, -5); near(st.steepestSlopePercent, 30); assert.equal(st.steepestAt, 50)
  assert.equal(st.maxElevation, 110); assert.equal(st.minElevation, 95)
})

test('grade check: pass, fail and the length over the limit', () => {
  const flat = Array.from({ length: 11 }, (_, i) => ({ distance: i * 10, elevation: 100 + i * 0.3 })) // 3 percent
  assert.deepEqual(tr.terrainStats(flat, 5).grade, { limitPercent: 5, passes: true, lengthOver: 0 })
  const ramp = [{ distance: 0, elevation: 0 }, { distance: 10, elevation: 0.2 }, { distance: 20, elevation: 1.2 }, { distance: 30, elevation: 1.4 }]
  const g = tr.terrainStats(ramp, 5).grade
  assert.equal(g.passes, false); near(g.lengthOver, 10)
})

test('one noisy sample over a very short run does not report a cliff', () => {
  const st = tr.terrainStats([{ distance: 0, elevation: 100 }, { distance: 0.5, elevation: 101 }, { distance: 10, elevation: 100.5 }])
  assert.ok(st.steepestSlopePercent < 10, String(st.steepestSlopePercent))
})

test('samples with no elevation are skipped; nothing usable returns null', () => {
  const st = tr.terrainStats([{ distance: 0, elevation: 100 }, { distance: 10, elevation: NaN }, { distance: 20, elevation: null }, { distance: 30, elevation: 103 }])
  assert.equal(st.samples, 2); near(st.averageSlopePercent, 10)
  assert.equal(tr.terrainStats([]), null)
  assert.equal(tr.terrainStats([{ distance: 0, elevation: NaN }]), null)
  const point = tr.terrainStats([{ distance: 0, elevation: 1402.5 }])
  assert.equal(point.startElevation, 1402.5); assert.equal(point.mapLength, 0); assert.equal(point.averageSlopePercent, 0)
})

test('pathSignature changes when a vertex moves', () => {
  const a = [[-108.5, 39], [-108.4, 39.1], [-108.3, 39]]
  const b = [[-108.5, 39], [-108.4, 39.2], [-108.3, 39]]
  assert.notEqual(tr.pathSignature(a), tr.pathSignature(b))
  assert.equal(tr.pathSignature(a), tr.pathSignature(a.map(p => p.slice())))
  assert.equal(tr.pathSignature([]), '')
})

test('help guide: terrain lines appear only when the setting is on, and the grade line only with a limit', () => {
  const messages = loadTs('runtime/translations/default.ts').default
  const { buildHelpSections } = loadTs('runtime/helpSections.ts')
  const t = makeT(messages)
  const labels = new Proxy({}, { get: (_t, k) => String(k) })
  const base = new Proxy({ labels }, { get: (o, k) => (k in o ? o[k] : true) })
  const make = (terrain, terrainGrade) => JSON.stringify(buildHelpSections(t, new Proxy({ labels, terrain, terrainGrade }, { get: (o, k) => (k in o ? o[k] : true) })))
  assert.ok(base.labels)
  const off = make(false, false)
  assert.ok(!off.includes(messages.helpTerrain1)); assert.ok(!off.includes(messages.helpTroubleTerrain)); assert.ok(!off.includes('Get terrain'))
  const on = make(true, false)
  assert.ok(on.includes(messages.helpTerrain1)); assert.ok(on.includes(messages.helpTroubleTerrain)); assert.ok(!on.includes(messages.helpTerrainGrade))
  assert.ok(make(true, true).includes(messages.helpTerrainGrade))
  const sections = buildHelpSections(t, new Proxy({ labels, terrain: true, terrainGrade: true }, { get: (o, k) => (k in o ? o[k] : true) }))
  assert.equal(new Set(sections.map(s => s.icon)).size, sections.length, 'icons are distinct')
  assert.equal(sections[0].key, 'start'); assert.equal(sections[sections.length - 1].key, 'tips'); assert.equal(sections[sections.length - 2].key, 'trouble')
  for (const [key, value] of Object.entries(messages)) {
    if (!/^(terrain|helpTerrain|helpTroubleTerrain)/.test(key)) continue
    assert.ok(!/[\u2013\u2014]/.test(value), key + ' has a dash')
    assert.ok(!/\b(instance|session|persist|sync|toggle|modal)\b/i.test(value), key + ' uses a banned word')
  }
  // The guide names the button exactly as the interface spells it.
  assert.ok(on.includes(messages.terrainGet))
})

test('groundRatio is never below 1, so ground length cannot read shorter than the measured length', () => {
  const flat = tr.terrainStats([{ distance: 0, elevation: 10 }, { distance: 100, elevation: 10 }])
  assert.equal(tr.groundRatio(flat), 1)
  const hill = tr.terrainStats([{ distance: 0, elevation: 0 }, { distance: 30, elevation: 40 }])
  near(tr.groundRatio(hill), 50 / 30)
  // A widget length of 16391 with almost flat ground must stay at or above 16391.
  assert.ok(16391 * tr.groundRatio(flat) >= 16391)
  assert.equal(tr.groundRatio(null), 1)
  assert.equal(tr.groundRatio({ mapLength: 0, groundLength: 5 }), 1)
  assert.equal(tr.groundRatio({ mapLength: 10, groundLength: NaN }), 1)
})

// ---------------------------------------------------------------- profile (1.7.0)

const hill = () => tr.buildProfile(
  [0, 10, 20, 30, 40].map((d, i) => ({ distance: d, lon: -108.5 + i * 0.0001, lat: 39.07 })),
  [100, 101, 103, 102, 100]
)

test('buildProfile keeps order and leaves out readings with no height', () => {
  const p = tr.buildProfile(
    [{ distance: 20, lon: 1, lat: 1 }, { distance: 0, lon: 0, lat: 0 }, { distance: 10, lon: 0.5, lat: 0.5 }],
    [5, 3, NaN]
  )
  assert.deepEqual(p.map(x => x.d), [0, 20])
  assert.deepEqual(p.map(x => x.z), [3, 5])
  assert.deepEqual(tr.buildProfile([], []), [])
})

test('slopeDegrees: 100 percent is 45 degrees and a cliff reads over 100 percent', () => {
  near(tr.slopeDegrees(100), 45)
  near(tr.slopeDegrees(0), 0)
  assert.ok(tr.slopeDegrees(437.3) > 77 && tr.slopeDegrees(437.3) < 78)
  near(tr.slopeDegrees(-100), -45)
  assert.equal(tr.slopeDegrees(NaN), 0)
})

test('gradeBand: limits at 3, 8, 15 and 25 percent, downhill judged like uphill', () => {
  assert.equal(tr.gradeBand(0), 'flat')
  assert.equal(tr.gradeBand(2.9), 'flat')
  assert.equal(tr.gradeBand(3), 'gentle')
  assert.equal(tr.gradeBand(-7.9), 'gentle')
  assert.equal(tr.gradeBand(8), 'moderate')
  assert.equal(tr.gradeBand(-15), 'steep')
  assert.equal(tr.gradeBand(25), 'severe')
  assert.equal(tr.gradeBand(437), 'severe')
  assert.equal(tr.gradeBand(NaN), 'flat')
})

test('profileGrades: signed slope at each point, uphill positive, one point is zero', () => {
  const g = tr.profileGrades(hill())
  assert.equal(g.length, 5)
  near(g[0], 10) // 100 to 101 over 10 m
  near(g[1], 15) // 100 to 103 over 20 m
  near(g[2], 5) // 101 to 102 over 20 m
  near(g[3], -15)
  near(g[4], -20)
  assert.deepEqual(tr.profileGrades([{ d: 0, z: 5, lon: 0, lat: 0 }]), [0])
  assert.deepEqual(tr.profileGrades([]), [])
})

test('profileGrades: readings closer than the minimum run are judged over a longer run', () => {
  const p = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map(d => ({ d, z: d === 1.5 ? 5 : 0, lon: 0, lat: 0 }))
  const g = tr.profileGrades(p)
  // Without the minimum run the spike would read 1000 percent over half a meter.
  assert.ok(Math.max(...g.map(Math.abs)) <= 5 / 3 * 100 + 1e-6)
})

test('nearestIndex: the closest reading, clamped at both ends', () => {
  const p = hill()
  assert.equal(tr.nearestIndex(p, -5), 0)
  assert.equal(tr.nearestIndex(p, 0), 0)
  assert.equal(tr.nearestIndex(p, 14), 1)
  assert.equal(tr.nearestIndex(p, 16), 2)
  assert.equal(tr.nearestIndex(p, 999), 4)
  assert.equal(tr.nearestIndex(p, NaN), 0)
  assert.equal(tr.nearestIndex([], 3), -1)
})

test('niceTicks: round values inside the range', () => {
  assert.deepEqual(tr.niceTicks(0, 100, 4), [0, 25, 50, 75, 100])
  assert.deepEqual(tr.niceTicks(4544, 4663, 3), [4550, 4600, 4650])
  assert.deepEqual(tr.niceTicks(7, 7), [7])
  assert.deepEqual(tr.niceTicks(NaN, 3), [])
  const t = tr.niceTicks(100, 0, 4)
  assert.equal(t[0], 0)
})

test('profileLayout: every point is inside the plot, runs share a band, ticks are in shown units', () => {
  const p = hill()
  const g = tr.profileGrades(p)
  const pad = { left: 40, right: 10, top: 10, bottom: 20 }
  const L = tr.profileLayout(p, g, 300, 150, pad, 3.28084, 3.28084)
  assert.equal(L.points.length, 5)
  near(L.points[0].x, 40)
  near(L.points[4].x, 290)
  L.points.forEach(pt => assert.ok(pt.y >= 10 && pt.y <= 130))
  // The highest reading is drawn highest (smallest y).
  assert.equal(L.points.indexOf(L.points.reduce((a, b) => (b.y < a.y ? b : a))), 2)
  assert.ok(L.area.startsWith('M40,130') && L.area.endsWith('Z'))
  assert.ok(L.runs.length >= 2)
  L.runs.forEach(r => assert.ok(tr.GRADE_BANDS.includes(r.band) && r.path.startsWith('M')))
  // Elevation ticks are feet (about 328 to 338 here), not meters.
  L.yTicks.forEach(t => assert.ok(t.value > 320 && t.value < 345 && t.y >= 10 && t.y <= 130))
  assert.equal(L.xTicks[0].value, 0)
  near(L.xTicks[0].x, 40)
})

test('profileLayout: nothing to draw for one point, no length or no room', () => {
  const pad = { left: 40, right: 10, top: 10, bottom: 20 }
  assert.equal(tr.profileLayout([{ d: 0, z: 1, lon: 0, lat: 0 }], [0], 300, 150, pad), null)
  assert.equal(tr.profileLayout([{ d: 5, z: 1, lon: 0, lat: 0 }, { d: 5, z: 2, lon: 0, lat: 0 }], [0, 0], 300, 150, pad), null)
  assert.equal(tr.profileLayout(hill(), [], 40, 150, pad), null)
  // Dead flat ground still draws, in the middle of the plot.
  const flat = tr.profileLayout([{ d: 0, z: 50, lon: 0, lat: 0 }, { d: 100, z: 50, lon: 0, lat: 0 }], [0, 0], 300, 150, pad)
  assert.ok(flat && flat.points[0].y > 10 && flat.points[0].y < 130)
  assert.equal(flat.runs.length, 1)
  assert.equal(flat.runs[0].band, 'flat')
})

test('elevationUnit: feet for imperial lengths, meters for metric, anything else unchanged', () => {
  assert.equal(tr.elevationUnit('miles'), 'feet')
  assert.equal(tr.elevationUnit('feet'), 'feet')
  assert.equal(tr.elevationUnit('yards'), 'feet')
  assert.equal(tr.elevationUnit('kilometers'), 'meters')
  assert.equal(tr.elevationUnit('meters'), 'meters')
  assert.equal(tr.elevationUnit('chains'), 'chains')
})

test('positionAlong: the same spot in map coordinates, null when the lines do not match', () => {
  const lonLat = [[-108.5, 39.07], [-108.49, 39.07], [-108.49, 39.08]]
  const xy = [[0, 0], [1000, 0], [1000, 500]]
  const leg1 = tr.haversine(lonLat[0], lonLat[1])
  const leg2 = tr.haversine(lonLat[1], lonLat[2])
  assert.deepEqual(tr.positionAlong(lonLat, xy, 0), [0, 0])
  const half = tr.positionAlong(lonLat, xy, leg1 / 2)
  near(half[0], 500, 1e-6); near(half[1], 0)
  const up = tr.positionAlong(lonLat, xy, leg1 + leg2 / 2)
  near(up[0], 1000); near(up[1], 250, 1e-6)
  assert.deepEqual(tr.positionAlong(lonLat, xy, leg1 + leg2 + 50), [1000, 500])
  assert.equal(tr.positionAlong(lonLat, [[0, 0]], 5), null)
  assert.equal(tr.positionAlong(lonLat, [[0, 0], [NaN, 0], [1, 1]], 5), null)
})

test('profileCsv: a header and one row for each reading', () => {
  const p = hill()
  const csv = tr.profileCsv(p, tr.profileGrades(p))
  const lines = csv.trim().split('\n')
  assert.equal(lines.length, 6)
  assert.equal(lines[0], 'distance_m,elevation_m,slope_percent,longitude,latitude')
  assert.equal(lines[1], '0.00,100.00,10.00,-108.5000000,39.0700000')
})

test('wiring: the profile, plain-words slope and map marker are all behind the terrain setting', () => {
  const w = readText('src/runtime/widget.tsx')
  const at = w.indexOf('renderTerrain(m: MeasurementRecord)')
  const body = w.slice(at, w.indexOf('openDetailView(id: string)'))
  assert.ok(body.indexOf('if (!this.terrainOn()) return null') < body.indexOf('<ElevationProfile'))
  assert.ok(body.includes('terrainSlopeText(stats.averageSlopePercent)'))
  assert.ok(body.includes('terrainSteepText(stats.steepestSlopePercent)'))
  assert.ok(w.includes('this.clearProfileMarker();'))
  const c = readText('src/runtime/components/ElevationProfile.tsx')
  assert.ok(c.includes('role="slider"') && c.includes('aria-valuetext'))
  assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(c), 'no hard-coded colors in the graph')
})

test('detail view takes the whole pane: tools, units and statistics are hidden unless a tool is active', () => {
  const w = readText('src/runtime/widget.tsx')
  const gate = '{!(this.state.detailViewMeasurementId && !currentTool && measurements.some(m => m.id === this.state.detailViewMeasurementId)) && (<>'
  const at = w.indexOf(gate)
  assert.ok(at > 0)
  const end = w.indexOf('{this.state.restoreBannerCount !== null', at)
  const inside = w.slice(at, end)
  assert.ok(inside.includes('className="control-section"'))
  assert.ok(inside.includes('showStatisticsToggle'))
  assert.ok(inside.includes('showUnitToggle'))
  // The detail view itself and the Help button stay outside the gate.
  assert.ok(w.indexOf('this.renderDetailView(detailMeasurement, config)') > end)
})

test('opening a detail view turns the active tool off first, so the detail always gets the whole pane', () => {
  const w = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src/runtime/widget.tsx'), 'utf8')
  const open = w.slice(w.indexOf('    openDetailView(id: string) {'), w.indexOf('    stopActiveToolForDetail() {'))
  assert.ok(open.indexOf('this.stopActiveToolForDetail();') > 0)
  assert.ok(open.indexOf('this.stopActiveToolForDetail();') < open.indexOf('detailViewMeasurementId: id'))
  // Select mode still toggles selection without touching the tool.
  assert.ok(open.indexOf('this.toggleSelected(id);') < open.indexOf('this.stopActiveToolForDetail();'))
  const stop = w.slice(w.indexOf('    stopActiveToolForDetail() {'), w.indexOf('    /** Return to the list view'))
  assert.match(stop, /if \(tool === 'edit'\) \{ this\.stopEditingVertices\(\); return; \}/)
  assert.match(stop, /currentTool: null/)
  assert.match(stop, /sketchWidget\?\.cancel\(\)/)
})
