import { duration, STAGE_LABELS, type AgentStats } from './stats'
import { TraceList } from './TraceList'
import type { AgentMeta, RunEvent } from './types'

const STATE_LABEL = { idle: 'Waiting', queued: 'Waiting', running: 'Working now', done: 'Done', error: 'Failed' }

export function AgentList({
  agents,
  stats,
  selected,
  onSelect,
  now,
}: {
  agents: AgentMeta[]
  stats: Map<string, AgentStats>
  selected: string | null
  onSelect: (id: string | null) => void
  now: number
}) {
  return (
    <nav className="agent-list" aria-label="Agents">
      <h2>Agents</h2>
      <ul>
        {agents.map((a) => {
          const s = stats.get(a.id)!
          const calls = s.searches + s.reads
          const sel = selected === a.id
          return (
            <li key={a.id}>
              <button className={`agent-item state-${s.state} ${sel ? 'is-selected' : ''}`} aria-pressed={sel}
                onClick={() => onSelect(sel ? null : a.id)}>
                <span className="agent-item-name">{a.name}</span>
                <span className="agent-item-meta">
                  {STATE_LABEL[s.state]}
                  {s.first !== undefined && `, ${duration(s, now).toFixed(0)}s`}
                  {calls > 0 && `, ${calls} web calls`}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

type Metric = { label: string; value: string; frac: number; tone: string }

export function Bars({ rows }: { rows: Metric[] }) {
  return (
    <ul className="metrics">
      {rows.map((m) => (
        <li key={m.label}>
          <div className="metric-head">
            <span>{m.label}</span>
            <b className={`tone-${m.tone}`}>{m.value}</b>
          </div>
          <div className="metric-track">
            <span className={`metric-bar bar-${m.tone}`} style={{ width: `${Math.max(m.frac, 0.015) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

export function SpanBar({ spans }: { spans: Record<string, number> }) {
  const stages = Object.keys(STAGE_LABELS).filter((k) => (spans[k] ?? 0) > 0.05)
  const total = stages.reduce((n, k) => n + spans[k], 0)
  if (!total) return null
  return (
    <div className="span">
      <h3>Where the time went</h3>
      <div className="span-bar" role="img" aria-label={stages.map((k) => `${STAGE_LABELS[k]} ${spans[k].toFixed(1)}s`).join(', ')}>
        {stages.map((k) => (
          <span key={k} className={`span-seg stage-${k}`} style={{ flexGrow: spans[k] }} title={`${STAGE_LABELS[k]}: ${spans[k].toFixed(1)}s`} />
        ))}
      </div>
      <ul className="span-legend">
        {stages.map((k) => (
          <li key={k}>
            <i className={`stage-${k}`} /> {STAGE_LABELS[k]} {spans[k].toFixed(1)}s
          </li>
        ))}
      </ul>
    </div>
  )
}

export function AgentInspector({
  agents,
  stats,
  selected,
  events,
  now,
  onClose,
}: {
  agents: AgentMeta[]
  stats: Map<string, AgentStats>
  selected: string | null
  events: RunEvent[]
  now: number
  onClose: () => void
}) {
  const all = [...stats.values()]
  const max = (f: (s: AgentStats) => number) => Math.max(...all.map(f), 1)
  const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))

  if (!selected) {
    const totals = all.reduce(
      (t, s) => {
        for (const [k, v] of Object.entries(s.spans)) t.spans[k] = (t.spans[k] ?? 0) + v
        t.tokens += s.tokensIn + s.tokensOut
        return t
      },
      { spans: {} as Record<string, number>, tokens: 0 },
    )
    const longest = max((s) => duration(s, now))
    return (
      <aside className="inspector" aria-label="Run overview">
        <header className="insp-head">
          <div>
            <h2>Whole run</h2>
            <p>Select an agent to see its metrics and full trace.</p>
          </div>
        </header>
        <Bars
          rows={agents.map((a) => {
            const s = stats.get(a.id)!
            const d = duration(s, now)
            return {
              label: a.name,
              value: s.first === undefined ? 'waiting' : `${d.toFixed(0)}s`,
              frac: d / longest,
              tone: s.state === 'running' ? 'live' : s.state === 'error' ? 'err' : 'done',
            }
          })}
        />
        <p className="insp-total">{fmt(totals.tokens)} tokens across all agents</p>
        <SpanBar spans={totals.spans} />
        <h3 className="insp-trace-title">Latest steps</h3>
        <TraceList agents={agents} events={events.slice(-60)} showAgent />
      </aside>
    )
  }

  const meta = agents.find((a) => a.id === selected)!
  const s = stats.get(selected)!
  const d = duration(s, now)
  return (
    <aside className="inspector" aria-label={`${meta.name} details`}>
      <header className="insp-head">
        <div>
          <h2>{meta.name}</h2>
          <p>{meta.role}</p>
        </div>
        <span className={`state-chip state-${s.state}`}>{STATE_LABEL[s.state]}</span>
        <button className="insp-close" onClick={onClose} aria-label="Back to whole run">
          ✕
        </button>
      </header>
      <Bars
        rows={[
          { label: 'Time working', value: `${d.toFixed(1)}s`, frac: d / max((x) => duration(x, now)), tone: 'live' },
          { label: 'Web searches', value: String(s.searches), frac: s.searches / max((x) => x.searches), tone: 'live' },
          { label: 'Pages read', value: String(s.reads), frac: s.reads / max((x) => x.reads), tone: 'live' },
          { label: 'Failed calls', value: String(s.failed), frac: s.failed / max((x) => x.failed), tone: 'err' },
          { label: 'Reasoning steps', value: String(s.reasoning), frac: s.reasoning / max((x) => x.reasoning), tone: 'done' },
          { label: 'Model turns', value: String(s.turns), frac: s.turns / max((x) => x.turns), tone: 'done' },
          {
            label: 'Tokens in / out',
            value: `${fmt(s.tokensIn)} / ${fmt(s.tokensOut)}`,
            frac: (s.tokensIn + s.tokensOut) / max((x) => x.tokensIn + x.tokensOut),
            tone: 'done',
          },
        ]}
      />
      <SpanBar spans={s.spans} />
      <h3 className="insp-trace-title">Trace</h3>
      <TraceList agents={agents} events={s.events} showAgent={false} />
    </aside>
  )
}
