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
