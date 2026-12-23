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
