import { React } from 'jimu-core'
import { useTheme } from 'jimu-theme'
import { useTokens } from '../theme'
import { __locale } from '../i18n-t'
import { profileLayout, nearestIndex, GRADE_BANDS } from '../terrain'
import type { ProfilePoint, GradeBand } from '../terrain'

/**
 * The elevation profile graph in a measurement's Terrain block: elevation against
 * distance, the line colored by how steep it is, and a cursor that follows the pointer
 * (or the arrow keys) and reports where it is so the widget can mark the same spot on
 * the map. Plain SVG, no chart library.
 *
 * The parent widget is a class component, so this small function component holds the
 * hooks (the same approach FirstRunHint uses).
 */
export interface ElevationProfileProps {
  profile: ProfilePoint[]
  /** Signed slope in percent at each profile point. */
  grades: number[]
  /** Units shown for each meter of elevation and of distance, so the axes come out round. */
  zFactor: number
  dFactor: number
  /** Short unit names for the axis captions. */
  zUnit: string
  dUnit: string
  /** Text for the cursor's position, already in the app language and units. */
  describe: (index: number) => string
  labels: {
    title: string
    hint: string
    keys: string
    legend: string
    bands: { [band in GradeBand]: string }
  }
  /** Called with the profile index under the cursor, or -1 when there is none. */
  onCursor: (index: number) => void
}

const W = 340
const H = 150
const PAD = { left: 44, right: 8, top: 18, bottom: 22 }

const number = (value: number): string => {
  try { return new Intl.NumberFormat(__locale(), { maximumFractionDigits: 2 }).format(value) } catch (e) { return String(value) }
}

const ElevationProfile: React.FC<ElevationProfileProps> = (props) => {
  const { profile, grades, zFactor, dFactor, zUnit, dUnit, describe, labels, onCursor } = props
  const tokens = useTokens()
  const theme: any = useTheme()
  const success: string = theme?.sys?.color?.success?.main ?? tokens.primary
  const [index, setIndex] = React.useState(-1)
  const [focused, setFocused] = React.useState(false)
  const svgRef = React.useRef<SVGSVGElement>(null)
  const uid = React.useId()

  const layout = React.useMemo(
    () => profileLayout(profile, grades, W, H, PAD, zFactor, dFactor),
    [profile, grades, zFactor, dFactor]
  )

  const move = React.useCallback((next: number) => {
    setIndex(next)
    onCursor(next)
  }, [onCursor])

  // A new profile (Update terrain, or another measurement) starts with no cursor.
  React.useEffect(() => { setIndex(-1) }, [profile])
  // Take the map marker away when the graph goes.
  React.useEffect(() => () => { onCursor(-1) }, [onCursor])

  if (!layout) return null
  const n = profile.length
  const bandStyle: { [band in GradeBand]: { color: string, width: number } } = {
    flat: { color: success, width: 2 },
    gentle: { color: tokens.primary, width: 2 },
    moderate: { color: tokens.warning, width: 2.5 },
    steep: { color: tokens.danger, width: 2.5 },
    severe: { color: tokens.danger, width: 4 }
  }

  const fromPointer = (evt: React.PointerEvent<SVGSVGElement>): void => {
    const box = svgRef.current?.getBoundingClientRect()
    if (!box || box.width <= 0) return
    const x = (evt.clientX - box.left) / box.width * W
    const f = Math.min(1, Math.max(0, (x - layout.plot.left) / (layout.plot.right - layout.plot.left)))
    const d = profile[0].d + f * (profile[n - 1].d - profile[0].d)
    move(nearestIndex(profile, d))
  }

  const onKeyDown = (evt: React.KeyboardEvent<HTMLDivElement>): void => {
    const at = index < 0 ? 0 : index
    const big = Math.max(1, Math.round(n / 10))
    let next = -2
    if (evt.key === 'ArrowRight' || evt.key === 'ArrowUp') next = Math.min(n - 1, index < 0 ? 0 : at + 1)
    else if (evt.key === 'ArrowLeft' || evt.key === 'ArrowDown') next = Math.max(0, at - 1)
    else if (evt.key === 'PageUp') next = Math.min(n - 1, at + big)
    else if (evt.key === 'PageDown') next = Math.max(0, at - big)
    else if (evt.key === 'Home') next = 0
    else if (evt.key === 'End') next = n - 1
    else if (evt.key === 'Escape') next = -1
    if (next === -2) return
    evt.preventDefault()
    evt.stopPropagation()
    move(next)
  }

  const cursor = index >= 0 && index < n ? layout.points[index] : null
  const small: React.CSSProperties = { fontSize: '11px', lineHeight: 1.4, color: tokens.textSecondary }
  const present = GRADE_BANDS.filter(b => layout.runs.some(r => r.band === b))

  return (
    <div style={{ margin: '8px 0' }}>
      <div id={`${uid}-title`} style={{ fontSize: '12px', fontWeight: 600, color: tokens.text, marginBottom: '2px' }}>{labels.title}</div>
      <div role="status" aria-live="polite" style={{ ...small, minHeight: '16px', color: cursor ? tokens.text : tokens.textSecondary }}>
        {cursor ? describe(index) : labels.hint}
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-labelledby={`${uid}-title`}
        aria-describedby={`${uid}-keys`}
        aria-valuemin={0}
        aria-valuemax={n - 1}
        aria-valuenow={index < 0 ? 0 : index}
        aria-valuetext={index < 0 ? labels.hint : describe(index)}
        onKeyDown={onKeyDown}
        onFocus={() => { setFocused(true) }}
        onBlur={() => { setFocused(false) }}
        style={{ borderRadius: tokens.radius, outline: focused ? `2px solid ${tokens.primary}` : 'none', outlineOffset: '2px', touchAction: 'none' }}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          role="presentation"
          style={{ display: 'block', cursor: 'crosshair', color: tokens.text }}
          onPointerMove={fromPointer}
          onPointerDown={fromPointer}
          onPointerLeave={() => { if (!focused) move(-1) }}
        >
          {layout.yTicks.map(t => (
            <g key={`y${t.value}`}>
              <line x1={layout.plot.left} x2={layout.plot.right} y1={t.y} y2={t.y} stroke={tokens.divider} strokeWidth={1} />
              <text x={layout.plot.left - 4} y={t.y + 3} textAnchor="end" fontSize={9} fill={tokens.textSecondary}>{number(t.value)}</text>
            </g>
          ))}
          {layout.xTicks.map(t => (
            <text key={`x${t.value}`} x={t.x} y={H - 8} textAnchor={t.value === 0 ? 'start' : 'middle'} fontSize={9} fill={tokens.textSecondary}>{number(t.value)}</text>
          ))}
          <text x={2} y={8} fontSize={9} fill={tokens.textSecondary}>{zUnit}</text>
          <text x={layout.plot.right} y={H - 0.5} textAnchor="end" fontSize={9} fill={tokens.textSecondary}>{dUnit}</text>
          <path d={layout.area} fill="currentColor" opacity={0.08} />
          <line x1={layout.plot.left} x2={layout.plot.right} y1={layout.plot.bottom} y2={layout.plot.bottom} stroke={tokens.divider} strokeWidth={1} />
          {layout.runs.map((run, i) => (
            <path key={i} d={run.path} fill="none" stroke={bandStyle[run.band].color} strokeWidth={bandStyle[run.band].width} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {cursor && (
            <g>
              <line x1={cursor.x} x2={cursor.x} y1={layout.plot.top} y2={layout.plot.bottom} stroke="currentColor" strokeWidth={1} strokeDasharray="3 2" />
              <circle cx={cursor.x} cy={cursor.y} r={4} fill={tokens.surface} stroke="currentColor" strokeWidth={2} />
            </g>
          )}
        </svg>
      </div>
      <div id={`${uid}-keys`} style={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>{labels.keys}</div>
      <div style={{ ...small, display: 'flex', flexWrap: 'wrap', gap: '2px 10px', marginTop: '2px' }} aria-label={labels.legend} role="group">
        <span>{labels.legend}</span>
        {present.map(band => (
          <span key={band} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <span aria-hidden="true" style={{ display: 'inline-block', width: '14px', height: `${bandStyle[band].width + 1}px`, background: bandStyle[band].color, borderRadius: '2px' }} />
            {labels.bands[band]}
          </span>
        ))}
      </div>
    </div>
  )
}

export default ElevationProfile
