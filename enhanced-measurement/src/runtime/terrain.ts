/**
 * Terrain figures for a measurement: true ground length, elevations, slope and a
 * grade check, worked out from elevations sampled along the measured line.
 *
 * Pure math only: no Experience Builder or Maps SDK imports, so this file is unit
 * tested with the node --test loader (tests/terrain.test.cjs). The widget does the
 * one network step (asking the elevation service for the heights) and hands the
 * numbers here. Everything is in meters and percent; the widget converts for display.
 */

/** Saved in the widget config. Off unless `enabled` is exactly true. */
export interface TerrainConfig {
  enabled?: boolean
  /** Elevation service (a tiled elevation image service). Empty uses DEFAULT_ELEVATION_URL. */
  elevationUrl?: string
  /** Grade limit in percent for the grade check. 0 or empty turns the check off. */
  gradeLimitPercent?: number
}

/** Esri's public world elevation service. Needs no key or sign-in. */
export const DEFAULT_ELEVATION_URL = 'https://elevation3d.arcgis.com/arcgis/rest/services/WorldElevation3D/Terrain3D/ImageServer'
export const MAX_SAMPLES = 300
/** Slope is judged over runs at least this long, so one noisy sample cannot report a cliff. */
export const MIN_SLOPE_RUN_METERS = 3

export function terrainEnabled (cfg: TerrainConfig | null | undefined): boolean {
  return !!cfg && cfg.enabled === true
}

/** The elevation service to ask: the configured https address, or Esri's world service. */
export function elevationUrl (cfg: TerrainConfig | null | undefined): string {
  const raw = String(cfg?.elevationUrl ?? '').trim()
  if (/^https:\/\/[^\s]+\/ImageServer\/?$/i.test(raw)) return raw.replace(/\/$/, '')
  return DEFAULT_ELEVATION_URL
}

export function gradeLimit (cfg: TerrainConfig | null | undefined): number {
  const n = Number(cfg?.gradeLimitPercent)
  return isFinite(n) && n > 0 ? Math.min(n, 1000) : 0
}

// ------------------------------------------------------------------ geometry

const R = 6371008.8 // mean earth radius, meters
const rad = (d: number): number => d * Math.PI / 180

/** Great-circle distance in meters between two [lon, lat] positions. */
export function haversine (a: number[], b: number[]): number {
  const dLat = rad(b[1] - a[1])
  const dLon = rad(b[0] - a[0])
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)))
}

/** The [lon, lat] vertices to follow for a measurement: a line's path, a polygon's outer ring, or one point. */
export function pathOf (measurement: { type?: string, geojson?: any, coordinates?: { lat: number, lon: number }, segments?: any[] }): number[][] {
  const clean = (list: any): number[][] => (Array.isArray(list) ? list : [])
    .filter((p: any) => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]))
    .map((p: any) => [Number(p[0]), Number(p[1])])
  const g = measurement?.geojson?.geometry ?? measurement?.geojson
  if (g && g.type === 'LineString') return clean(g.coordinates)
  if (g && g.type === 'Polygon') return clean(g.coordinates?.[0])
  if (g && g.type === 'Point') return clean([g.coordinates])
  const segs = Array.isArray(measurement?.segments) ? measurement.segments : []
  if (segs.length > 0) {
    const out: number[][] = []
    segs.forEach((s: any, i: number) => {
      if (i === 0 && s?.startPoint) out.push([s.startPoint.lon, s.startPoint.lat])
      if (s?.endPoint) out.push([s.endPoint.lon, s.endPoint.lat])
    })
    return clean(out)
  }
  const c = measurement?.coordinates
  if (c && isFinite(c.lat) && isFinite(c.lon)) return [[c.lon, c.lat]]
  return []
}

export interface SamplePosition { lon: number, lat: number, distance: number }

/**
 * Positions to ask the elevation service for: every vertex, plus evenly spaced points
 * between them so no gap is longer than `spacing` meters. The spacing grows as needed to
 * keep the count at or under `maxSamples`. `distance` is meters along the path.
 */
export function samplePositions (path: number[][], spacing = 10, maxSamples = MAX_SAMPLES): SamplePosition[] {
  if (!Array.isArray(path) || path.length === 0) return []
  if (path.length === 1) return [{ lon: path[0][0], lat: path[0][1], distance: 0 }]
  const legs = path.slice(1).map((p, i) => haversine(path[i], p))
  const total = legs.reduce((s, d) => s + d, 0)
  const room = Math.max(2, Math.min(maxSamples, MAX_SAMPLES)) - path.length
  let step = Math.max(0.5, spacing)
  // Extra points needed at this step; widen the step until they fit.
  const extra = (st: number): number => legs.reduce((n, d) => n + Math.max(0, Math.ceil(d / st) - 1), 0)
  if (room <= 0) step = Infinity
  else while (extra(step) > room) step *= 1.25
  const out: SamplePosition[] = [{ lon: path[0][0], lat: path[0][1], distance: 0 }]
  let run = 0
  for (let i = 0; i < legs.length; i++) {
    const a = path[i]; const b = path[i + 1]; const d = legs[i]
    const pieces = isFinite(step) ? Math.max(1, Math.ceil(d / step)) : 1
    for (let k = 1; k <= pieces; k++) {
      const f = k / pieces
      out.push({ lon: a[0] + (b[0] - a[0]) * f, lat: a[1] + (b[1] - a[1]) * f, distance: run + d * f })
    }
    run += d
  }
  // Guard against rounding: the last distance is the whole length.
  out[out.length - 1].distance = total
  return out
}

// --------------------------------------------------------------------- stats

export interface TerrainStats {
  /** Number of samples that had an elevation. */
  samples: number
  /** Length on the map (flat), meters. */
  mapLength: number
  /** Length following the ground, meters. Never shorter than mapLength. */
  groundLength: number
  startElevation: number
  endElevation: number
  minElevation: number
  maxElevation: number
  /** Total climb and total drop along the line, meters (both positive). */
  climb: number
  drop: number
  /** End minus start over the map length, percent. Negative runs downhill. */
  averageSlopePercent: number
  /** Steepest run found, percent (always positive), and where it starts, meters along the line. */
  steepestSlopePercent: number
  steepestAt: number
  /** Grade check, present only when a limit was given. */
  grade?: { limitPercent: number, passes: boolean, lengthOver: number }
}

/**
 * Work out the terrain figures from sampled elevations. Samples with no elevation
 * (NaN or null, such as off the edge of the service) are skipped. Returns null when
 * fewer than one sample has an elevation.
 */
/**
 * Ground length divided by map length for the sampled path, never below 1.
 * The widget multiplies its own measured length by this, so ground length
 * always uses the same length method as the measurement and cannot read shorter.
 */
export function groundRatio (stats: { mapLength: number, groundLength: number } | null | undefined): number {
  if (!stats || !(stats.mapLength > 0) || !isFinite(stats.groundLength)) return 1
  const ratio = stats.groundLength / stats.mapLength
  return isFinite(ratio) && ratio > 1 ? ratio : 1
}

export function terrainStats (
  samples: Array<{ distance: number, elevation: number | null | undefined }>,
  gradeLimitPercent = 0
): TerrainStats | null {
  const pts = (samples || [])
    .filter(s => s && isFinite(s.distance) && s.elevation !== null && s.elevation !== undefined && isFinite(Number(s.elevation)))
    .map(s => ({ d: Number(s.distance), z: Number(s.elevation) }))
    .sort((a, b) => a.d - b.d)
  if (pts.length === 0) return null
  const first = pts[0]; const last = pts[pts.length - 1]
  const stats: TerrainStats = {
    samples: pts.length,
    mapLength: last.d - first.d,
    groundLength: 0,
    startElevation: first.z,
    endElevation: last.z,
    minElevation: first.z,
    maxElevation: first.z,
    climb: 0,
    drop: 0,
    averageSlopePercent: 0,
    steepestSlopePercent: 0,
    steepestAt: first.d
  }
  let lengthOver = 0
  // Slope is taken over runs of at least MIN_SLOPE_RUN_METERS: walk forward from `from`
  // until the run is long enough, judge it, then start the next run where this one ended.
  let from = 0
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]; const b = pts[i]
    const run = b.d - a.d; const rise = b.z - a.z
    stats.groundLength += Math.sqrt(run * run + rise * rise)
    if (rise > 0) stats.climb += rise; else stats.drop -= rise
    if (b.z < stats.minElevation) stats.minElevation = b.z
    if (b.z > stats.maxElevation) stats.maxElevation = b.z
    const span = b.d - pts[from].d
    if (span >= MIN_SLOPE_RUN_METERS || (i === pts.length - 1 && span > 0)) {
      const pct = Math.abs((b.z - pts[from].z) / span) * 100
      if (pct > stats.steepestSlopePercent) { stats.steepestSlopePercent = pct; stats.steepestAt = pts[from].d }
      if (gradeLimitPercent > 0 && pct > gradeLimitPercent) lengthOver += span
      from = i
    }
  }
  if (stats.mapLength > 0) stats.averageSlopePercent = (last.z - first.z) / stats.mapLength * 100
  if (gradeLimitPercent > 0) {
    stats.grade = { limitPercent: gradeLimitPercent, passes: lengthOver === 0, lengthOver }
  }
  return stats
}

/** A short text that changes when the measured shape changes, so stale figures are not shown. */
export function pathSignature (path: number[][]): string {
  if (!path || path.length === 0) return ''
  const r = (n: number): string => Number(n).toFixed(7)
  const a = path[0]; const b = path[path.length - 1]
  let sum = 0
  for (const p of path) sum += p[0] * 3 + p[1] * 7
  return `${path.length}|${r(a[0])},${r(a[1])}|${r(b[0])},${r(b[1])}|${sum.toFixed(6)}`
}

// ------------------------------------------------------------------- profile
// The elevation profile: the same samples the figures come from, kept in order so
// they can be drawn as a graph and followed on the map.

export interface ProfilePoint {
  /** Meters along the line. */
  d: number
  /** Elevation, meters. */
  z: number
  lon: number
  lat: number
}

/** Pair sampled positions with their heights. Positions with no height are left out. */
export function buildProfile (positions: SamplePosition[], heights: Array<number | null | undefined>): ProfilePoint[] {
  const out: ProfilePoint[] = []
  ;(positions || []).forEach((p, i) => {
    const z = heights ? heights[i] : undefined
    if (!p || z === null || z === undefined || !isFinite(Number(z)) || !isFinite(p.distance)) return
    out.push({ d: Number(p.distance), z: Number(z), lon: p.lon, lat: p.lat })
  })
  return out.sort((a, b) => a.d - b.d)
}

/** Percent slope as an angle in degrees: 100 percent is 45 degrees. */
export function slopeDegrees (percent: number): number {
  const n = Number(percent)
  if (!isFinite(n)) return 0
  return Math.atan(n / 100) * 180 / Math.PI
}

export type GradeBand = 'flat' | 'gentle' | 'moderate' | 'steep' | 'severe'
/** Upper limits, in percent, of the first four bands. Anything above the last is severe. */
export const GRADE_BAND_LIMITS = [3, 8, 15, 25]
export const GRADE_BANDS: GradeBand[] = ['flat', 'gentle', 'moderate', 'steep', 'severe']

/** Which band a slope falls in. Uphill and downhill are judged the same. */
export function gradeBand (percent: number): GradeBand {
  const a = Math.abs(Number(percent))
  if (!isFinite(a)) return 'flat'
  for (let i = 0; i < GRADE_BAND_LIMITS.length; i++) if (a < GRADE_BAND_LIMITS[i]) return GRADE_BANDS[i]
  return 'severe'
}

/**
 * Signed slope in percent at each profile point (uphill positive). Each is taken over
 * a run of at least `minRun` meters around the point, so one odd reading cannot report
 * a cliff. A profile with one point, or no length, is all zero.
 */
export function profileGrades (profile: ProfilePoint[], minRun = MIN_SLOPE_RUN_METERS): number[] {
  const n = Array.isArray(profile) ? profile.length : 0
  const out: number[] = new Array(n).fill(0)
  if (n < 2) return out
  for (let i = 0; i < n; i++) {
    let a = Math.max(0, i - 1); let b = Math.min(n - 1, i + 1)
    if (i === 0) a = 0
    if (i === n - 1) b = n - 1
    // Widen the run, one step each side in turn, until it is long enough.
    let turn = 0
    while (profile[b].d - profile[a].d < minRun && (a > 0 || b < n - 1)) {
      if ((turn % 2 === 0 && b < n - 1) || a === 0) b++; else a--
      turn++
    }
    const run = profile[b].d - profile[a].d
    out[i] = run > 0 ? (profile[b].z - profile[a].z) / run * 100 : 0
  }
  return out
}

/** Index of the profile point nearest to `d` meters along the line. -1 for an empty profile. */
export function nearestIndex (profile: ProfilePoint[], d: number): number {
  const n = Array.isArray(profile) ? profile.length : 0
  if (n === 0) return -1
  if (!isFinite(d) || d <= profile[0].d) return 0
  if (d >= profile[n - 1].d) return n - 1
  let lo = 0; let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (profile[mid].d <= d) lo = mid; else hi = mid
  }
  return d - profile[lo].d <= profile[hi].d - d ? lo : hi
}

/** Round axis values (1, 2, 2.5 or 5 times a power of ten) covering min to max. */
export function niceTicks (min: number, max: number, count = 4): number[] {
  if (!isFinite(min) || !isFinite(max)) return []
  if (max < min) { const t = min; min = max; max = t }
  if (max === min) return [min]
  const raw = (max - min) / Math.max(1, count)
  const pow = Math.pow(10, Math.floor(Math.log10(raw)))
  const f = raw / pow
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow
  const out: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(Math.round(v / step) * step)
  return out
}

export interface ProfileLayout {
  /** One drawing position per profile point. */
  points: Array<{ x: number, y: number }>
  /** Path under the line, closed along the bottom, for the fill. */
  area: string
  /** The line, cut into stretches that share a grade band. */
  runs: Array<{ band: GradeBand, path: string }>
  yTicks: Array<{ value: number, y: number }>
  xTicks: Array<{ value: number, x: number }>
  plot: { left: number, right: number, top: number, bottom: number }
}

/**
 * Where everything goes on a graph `width` by `height`. `zFactor` and `dFactor` turn
 * meters into the units shown (so the axis values come out round in those units).
 */
export function profileLayout (
  profile: ProfilePoint[], grades: number[], width: number, height: number,
  pad: { left: number, right: number, top: number, bottom: number },
  zFactor = 1, dFactor = 1
): ProfileLayout | null {
  const n = Array.isArray(profile) ? profile.length : 0
  if (n < 2) return null
  const plot = { left: pad.left, right: width - pad.right, top: pad.top, bottom: height - pad.bottom }
  if (plot.right <= plot.left || plot.bottom <= plot.top) return null
  const d0 = profile[0].d; const d1 = profile[n - 1].d
  if (!(d1 > d0)) return null
  let zMin = Infinity; let zMax = -Infinity
  profile.forEach(p => { if (p.z < zMin) zMin = p.z; if (p.z > zMax) zMax = p.z })
  // Flat ground still gets a band to draw in, and a little room above and below.
  const span = Math.max(zMax - zMin, 2 / Math.max(zFactor, 1e-9))
  const lo = zMin - span * 0.08; const hi = zMax + span * 0.12
  const x = (d: number): number => plot.left + (d - d0) / (d1 - d0) * (plot.right - plot.left)
  const y = (z: number): number => plot.bottom - (z - lo) / (hi - lo) * (plot.bottom - plot.top)
  const r = (v: number): string => (Math.round(v * 10) / 10).toString()
  const points = profile.map(p => ({ x: x(p.d), y: y(p.z) }))
  const area = `M${r(points[0].x)},${r(plot.bottom)} ` + points.map(p => `L${r(p.x)},${r(p.y)}`).join(' ') + ` L${r(points[n - 1].x)},${r(plot.bottom)} Z`
  const runs: Array<{ band: GradeBand, path: string }> = []
  for (let i = 1; i < n; i++) {
    const band = gradeBand(((grades?.[i - 1] ?? 0) + (grades?.[i] ?? 0)) / 2)
    const last = runs[runs.length - 1]
    if (last && last.band === band) last.path += ` L${r(points[i].x)},${r(points[i].y)}`
    else runs.push({ band, path: `M${r(points[i - 1].x)},${r(points[i - 1].y)} L${r(points[i].x)},${r(points[i].y)}` })
  }
  const yTicks = niceTicks(lo * zFactor, hi * zFactor, 3).map(v => ({ value: v, y: y(v / zFactor) }))
  const xTicks = niceTicks(0, (d1 - d0) * dFactor, 4).map(v => ({ value: v, x: x(d0 + v / dFactor) }))
  return { points, area, runs, yTicks, xTicks, plot }
}

/** Elevation reads best in feet or meters, whatever unit the length is in. */
export function elevationUnit (linearUnit: string): string {
  const u = String(linearUnit || '').toLowerCase()
  if (['feet', 'miles', 'yards', 'inches', 'nauticalmiles', 'feet_us', 'us-feet'].includes(u)) return 'feet'
  if (['meters', 'kilometers', 'centimeters', 'millimeters', 'metres', 'kilometres'].includes(u)) return 'meters'
  return linearUnit
}

/**
 * Rough walking time in minutes: 12 minutes for each kilometer on the map plus
 * 10 minutes for each 100 meters of climb (Naismith's rule). An estimate only.
 */
export function walkingMinutes (mapLengthMeters: number, climbMeters: number): number {
  const len = Number(mapLengthMeters); const up = Number(climbMeters)
  if (!isFinite(len) || len <= 0) return 0
  return Math.round(len / 1000 * 12 + (isFinite(up) && up > 0 ? up / 100 * 10 : 0))
}

/**
 * Where `d` meters along the line falls in the map's own coordinates. `lonLat` is the
 * line the samples were taken on and `xy` the same vertices in map coordinates.
 * Returns null when the two do not line up.
 */
export function positionAlong (lonLat: number[][], xy: number[][], d: number): number[] | null {
  if (!Array.isArray(lonLat) || !Array.isArray(xy) || lonLat.length !== xy.length || lonLat.length === 0) return null
  if (xy.some(p => !Array.isArray(p) || !isFinite(p[0]) || !isFinite(p[1]))) return null
  if (lonLat.length === 1 || !isFinite(d) || d <= 0) return [xy[0][0], xy[0][1]]
  let run = 0
  for (let i = 1; i < lonLat.length; i++) {
    const leg = haversine(lonLat[i - 1], lonLat[i])
    if (d <= run + leg && leg > 0) {
      const f = (d - run) / leg
      return [xy[i - 1][0] + (xy[i][0] - xy[i - 1][0]) * f, xy[i - 1][1] + (xy[i][1] - xy[i - 1][1]) * f]
    }
    run += leg
  }
  const last = xy[xy.length - 1]
  return [last[0], last[1]]
}

/** Rows for the profile download: distance and elevation in meters, position, slope in percent. */
export function profileCsv (profile: ProfilePoint[], grades: number[]): string {
  const lines = ['distance_m,elevation_m,slope_percent,longitude,latitude']
  ;(profile || []).forEach((p, i) => {
    lines.push([p.d.toFixed(2), p.z.toFixed(2), (grades?.[i] ?? 0).toFixed(2), p.lon.toFixed(7), p.lat.toFixed(7)].join(','))
  })
  return lines.join('\n') + '\n'
}
