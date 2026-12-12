import type { KeyboardEvent } from 'react'
import { EDGES, type AgentStats } from './stats'
import type { AgentMeta } from './types'

// Clockwise from the top, ordered so most data-flow edges join neighbours.
const ORDER = ['intake', 'market', 'compliance', 'copywriter', 'verifier', 'render', 'director', 'launch']
const GLYPH: Record<string, string> = {
  intake: 'PDF',
  market: '$',
  compliance: '§',
  copywriter: 'Aa',
  verifier: '✓',
  render: '▶',
  director: '3D',
  launch: 'MI',
}

const W = 760
const H = 640
const CX = W / 2
const CY = H / 2 - 8
const R = 228
const NODE = 36

// Deterministic star field so the backdrop doesn't shimmer on re-render.
const STARS = Array.from({ length: 70 }, (_, i) => {
  const a = Math.sin(i * 12.9898) * 43758.5453
  const b = Math.sin(i * 78.233) * 12543.123
  return { x: (a - Math.floor(a)) * W, y: (b - Math.floor(b)) * H, r: i % 7 === 0 ? 1.4 : 0.8 }
})

function pos(id: string) {
  const i = Math.max(ORDER.indexOf(id), 0)
  const a = (i / ORDER.length) * Math.PI * 2 - Math.PI / 2
  return { x: CX + R * Math.cos(a), y: CY + R * Math.sin(a) }
}

function edgePath(from: string, to: string) {
  const a = pos(from)
  const b = pos(to)
  // Bend each edge toward the hub so it reads as flowing through the orchestrator's orbit.
  const mx = (a.x + b.x) / 2
  const my = (a.y + b.y) / 2
  const cx = CX + (mx - CX) * 0.55
  const cy = CY + (my - CY) * 0.55
  return `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`
}

function activity(s: AgentStats) {
  if (s.state === 'queued' || s.state === 'idle') return 'Waiting for inputs'
  if (s.state === 'done') return 'Done'
  if (s.state === 'error') return 'Failed'
  const t = s.last?.title ?? 'Working'
  return t.length > 30 ? `${t.slice(0, 29)}…` : t
}

export function AgentOrbit({
  agents,
  stats,
  selected,
  onSelect,
  runStatus,
  elapsed,
}: {
  agents: AgentMeta[]
  stats: Map<string, AgentStats>
  selected: string | null
  onSelect: (id: string | null) => void
  runStatus: string
  elapsed: number
}) {
  const byId = Object.fromEntries(agents.map((a) => [a.id, a]))
  const key = (id: string) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelect(selected === id ? null : id)
    }
  }

  return (
    <svg className="orbit" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Agent network">
      <defs>
        <radialGradient id="core-glow">
          <stop offset="0%" stopColor="#2973fa" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#2973fa" stopOpacity="0" />
        </radialGradient>
        <filter id="node-glow" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>

      {STARS.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.r} className="star" />
      ))}
      {[96, 150, R, R + 58].map((r) => (
        <circle key={r} cx={CX} cy={CY} r={r} className="ring" />
      ))}
      <circle cx={CX} cy={CY} r={170} fill="url(#core-glow)" />

      {ORDER.map((id) => {
        const p = pos(id)
        return <line key={id} x1={CX} y1={CY} x2={p.x} y2={p.y} className="spoke" />
      })}

      {EDGES.map(([from, to]) => {
        const target = stats.get(to)
        const source = stats.get(from)
        const cls =
          target?.state === 'running' ? 'flow is-live' : source?.state === 'done' ? 'flow is-done' : 'flow'
        return <path key={`${from}-${to}`} d={edgePath(from, to)} className={cls} />
      })}

      <g className={`core status-${runStatus}`}>
        <circle cx={CX} cy={CY} r={70} className="core-outer" />
        <circle cx={CX} cy={CY} r={54} className="core-inner" />
        {/* A small network glyph: the orchestrator fanning work out to agents. */}
        {[
          [-18, -16],
          [16, -18],
          [-24, 8],
          [24, 6],
          [0, 0],
          [-8, 22],
          [12, 22],
        ].map(([dx, dy], i, arr) => (
          <g key={i}>
            {i < arr.length - 1 && (
              <line
                x1={CX + dx}
                y1={CY + dy - 6}
                x2={CX + arr[4][0]}
                y2={CY + arr[4][1] - 6}
                className="core-link"
              />
            )}
            <circle cx={CX + dx} cy={CY + dy - 6} r={3.6} className="core-dot" />
          </g>
        ))}
        <text x={CX} y={CY + 98} className="core-label">
          Orchestrator
        </text>
        <text x={CX} y={CY + 118} className="core-sub">
          {runStatus === 'running' ? `Running, ${Math.round(elapsed)}s` : runStatus === 'done' ? `Finished in ${Math.round(elapsed)}s` : runStatus === 'error' ? 'Stopped' : 'Idle'}
        </text>
      </g>

      {ORDER.filter((id) => byId[id]).map((id) => {
        const s = stats.get(id)!
        const p = pos(id)
        const calls = s.searches + s.reads
        const isSel = selected === id
        const below = p.y >= CY - 10
        return (
          <g
            key={id}
            className={`node state-${s.state} ${isSel ? 'is-selected' : ''}`}
            transform={`translate(${p.x} ${p.y})`}
            role="button"
            tabIndex={0}
            aria-pressed={isSel}
            aria-label={`${byId[id].name}: ${activity(s)}. Show details.`}
            onClick={() => onSelect(isSel ? null : id)}
            onKeyDown={key(id)}
          >
            <circle r={NODE + 10} className="node-halo" filter="url(#node-glow)" />
            <circle r={NODE + 7} className="node-select" />
            <circle r={NODE} className="node-ring" />
            <circle r={NODE - 7} className="node-core" />
            <text className="node-glyph" dy="0.35em">
              {GLYPH[id]}
            </text>
            {calls > 0 && (
              <g transform={`translate(${NODE * 0.74} ${-NODE * 0.74})`}>
                <circle r={11} className="node-badge" />
                <text className="node-badge-text" dy="0.35em">
                  {calls}
                </text>
              </g>
            )}
            <text className="node-name" y={below ? NODE + 22 : -NODE - 26}>
              {byId[id].name}
            </text>
            <text className="node-sub" y={below ? NODE + 39 : -NODE - 10}>
              {activity(s)}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
