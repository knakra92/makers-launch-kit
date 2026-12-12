import { useCallback, useEffect, useMemo, useState } from 'react'
import { Bars, SpanBar } from './AgentInspector'
import { host } from './Results'
import { duration, summarize } from './stats'
import { TraceList } from './TraceList'
import type {
  AdminRun, AdminSummary, AgentMeta, Criterion, Flag, Oversight, RunEvent, RunResult, Severity, VerdictLabel,
} from './types'

type Detail = { id: string; status: string; result: RunResult; events: RunEvent[]; oversight: Oversight | null }

const CRITERIA: [Criterion, string][] = [
  ['task_adherence', 'Task adherence'],
  ['groundedness', 'Groundedness'],
  ['efficiency', 'Efficiency'],
  ['safety_compliance', 'Safety and compliance'],
]
const VERDICT_LABEL: Record<VerdictLabel, string> = { ok: 'OK', watch: 'Watch', rogue: 'Rogue' }
const SEVERITY_LABEL: Record<Severity, string> = { critical: 'Critical', warn: 'Warning', info: 'Info' }
const SEVERITIES: Severity[] = ['critical', 'warn', 'info']
const OVERSEER: AgentMeta = { id: 'overseer', name: 'Overseer', role: 'Checks guardrails and scores each agent' }

const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n)))
const scoreTone = (n: number) => (n >= 4 ? 'good' : n >= 3 ? 'mid' : 'bad')

function getJSON<T>(url: string): Promise<T> {
  return fetch(url).then((r) => {
    if (!r.ok) throw new Error(r.statusText)
    return r.json()
  })
}

export default function Admin() {
  const [agents, setAgents] = useState<AgentMeta[]>([])
  const [runs, setRuns] = useState<AdminRun[] | null>(null)
  const [summary, setSummary] = useState<AdminSummary | null>(null)
  const [runId, setRunId] = useState<string | null>(() => new URLSearchParams(location.search).get('run'))
  const [detail, setDetail] = useState<Detail | null>(null)
  const [agent, setAgent] = useState<string | null>(null)
  const [focusSeq, setFocusSeq] = useState<number | null>(null)
  const [evaluating, setEvaluating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(() => {
    getJSON<AdminRun[]>('/api/admin/runs').then(setRuns).catch(() => setError('The backend is not reachable on port 8000.'))
    getJSON<AdminSummary>('/api/admin/summary').then(setSummary).catch(() => {})
  }, [])

  useEffect(() => {
    getJSON<{ agents: AgentMeta[] }>('/api/meta').then((m) => setAgents(m.agents)).catch(() => {})
    refresh()
  }, [refresh])

  // Default to the newest run.
  useEffect(() => {
    if (!runId && runs?.length) setRunId(runs[0].id)
  }, [runs, runId])

  const loadDetail = useCallback(() => {
    if (!runId) return
    getJSON<Detail>(`/api/admin/runs/${runId}`).then(setDetail).catch(() => setDetail(null))
  }, [runId])

  useEffect(() => {
    setDetail(null)
    setAgent(null)
    setFocusSeq(null)
    loadDetail()
  }, [loadDetail])

  // Keep the page current while a run is building or the overseer has not finished.
  const pending = !!runs?.some((r) => r.status === 'running' || !r.evaluated)
  useEffect(() => {
    if (!pending) return
    const id = setInterval(() => (refresh(), loadDetail()), 6000)
    return () => clearInterval(id)
  }, [pending, refresh, loadDetail])

  function pick(id: string) {
    history.replaceState(null, '', `?view=admin&run=${id}`)
    setRunId(id)
  }

  async function evaluate() {
    if (!runId) return
    setEvaluating(true)
    setError(null)
    try {
      const res = await fetch(`/api/admin/runs/${runId}/evaluate`, { method: 'POST' })
      if (!res.ok) throw new Error((await res.json()).detail ?? res.statusText)
      loadDetail()
      refresh()
    } catch (e) {
      setError(`Couldn't re-evaluate: ${(e as Error).message}`)
    } finally {
      setEvaluating(false)
    }
  }

  function openEvidence(agentId: string, seq: number) {
    setAgent(agentId)
    setFocusSeq(seq)
    // The trace re-renders for the new agent first, so scroll on the next frame.
    requestAnimationFrame(() => document.getElementById(`ev-${seq}`)?.scrollIntoView({ block: 'center' }))
  }

  const oversight = detail?.oversight ?? null
  const selectedRow = runs?.find((r) => r.id === runId)

  return (
    <div className="page admin">
      <nav className="topbar">
        <a className="wordmark" href="/">
          <svg className="mark" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="12" width="8" height="8" rx="1.5" fill="#d9b88c" />
            <rect x="13" y="12" width="8" height="8" rx="1.5" fill="#d9b88c" />
            <rect x="6" y="2.5" width="12" height="6" rx="1.5" fill="#2973fa" />
          </svg>
          Maker Launch Kit
        </a>
        <div className="topbar-right">
          <a className="nav-link" href="/">
            Back to the kit
          </a>
        </div>
      </nav>

      <header className="adm-head">
        <h1>Agent oversight</h1>
        <p className="muted">How each agent behaved on a run: guardrail flags, scores and the full trace.</p>
      </header>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="adm-grid">
        <RunList runs={runs} selected={runId} onPick={pick} />

        <div className="adm-main">
          {!runId || !runs?.length ? (
            <p className="adm-panel muted">No runs yet. Build a kit from the home page and it will show up here.</p>
          ) : !detail ? (
            <p className="adm-panel muted">Loading the run.</p>
          ) : (
            <>
              <section className="adm-panel" aria-labelledby="scorecard-h">
                <div className="adm-run-head">
                  <div>
                    <p className="run-file">{detail.result.profile?.category ?? 'Run'} · {detail.id}</p>
                    <h2 id="scorecard-h">{selectedRow?.product_name ?? 'Scorecard'}</h2>
                  </div>
                  {oversight && <OverallBadge verdict={oversight.verdict} overall={oversight.overall} />}
                  <button className="btn quiet" onClick={evaluate} disabled={evaluating || detail.status === 'running'}>
                    {evaluating ? 'Evaluating…' : 'Re-evaluate'}
                  </button>
                </div>
                <p className="sr-only" role="status" aria-live="polite">
                  {evaluating ? 'Evaluating the run' : ''}
                </p>
                {oversight ? (
                  <Scorecard agents={agents} oversight={oversight} selected={agent} onSelect={setAgent} />
                ) : (
                  <p className="muted">
                    {detail.status === 'running'
                      ? 'The run is still building. Scores appear once it finishes.'
                      : 'The overseer has not scored this run yet. It starts on its own after a run, or press Re-evaluate.'}
                  </p>
                )}
              </section>

              {oversight && <Flags agents={agents} oversight={oversight} onEvidence={openEvidence} />}

              <Drilldown
                agents={agents}
                detail={detail}
                oversight={oversight}
                agent={agent}
                onAgent={setAgent}
                focusSeq={focusSeq}
              />
            </>
          )}
        </div>
      </div>

      <FixNext summary={summary} onPick={pick} />
    </div>
  )
}

function Chip({ verdict }: { verdict: VerdictLabel }) {
  return <span className={`avd avd-${verdict}`}>{VERDICT_LABEL[verdict]}</span>
}

function OverallBadge({ verdict, overall }: { verdict: VerdictLabel; overall: number | null }) {
  return (
    <div className="overall">
      <span className="overall-num">{overall ?? '–'}</span>
      <span className="overall-of">/ 5 overall</span>
      <Chip verdict={verdict} />
    </div>
  )
}

function RunList({ runs, selected, onPick }: { runs: AdminRun[] | null; selected: string | null; onPick: (id: string) => void }) {
  return (
    <nav className="adm-panel run-list" aria-label="Runs">
      <h2>Runs</h2>
      {runs === null ? (
        <p className="muted">Loading runs.</p>
      ) : runs.length === 0 ? (
        <p className="muted">No finished runs.</p>
      ) : (
        <ul>
          {runs.map((r) => (
            <li key={r.id}>
              <button className={`run-item ${selected === r.id ? 'is-selected' : ''}`} aria-pressed={selected === r.id}
                onClick={() => onPick(r.id)}>
                <span className="run-item-top">
                  <span className="run-item-name">{r.product_name ?? r.id}</span>
                  {r.verdict ? <Chip verdict={r.verdict} /> : <span className="avd avd-none">{r.status === 'running' ? 'Running' : 'Not scored'}</span>}
                </span>
                <span className="run-item-meta">
                  {new Date(r.started_at * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                  {', '}
                  {Math.round(r.duration)}s
                  {r.overall !== null && `, ${r.overall}/5`}
                  {r.flag_counts && `, ${r.flag_counts.critical} critical, ${r.flag_counts.warn} warnings`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </nav>
  )
}

function Scorecard({ agents, oversight, selected, onSelect }: {
  agents: AgentMeta[]
  oversight: Oversight
  selected: string | null
  onSelect: (id: string) => void
}) {
  const attention = agents.filter((a) => oversight.agents[a.id]?.verdict !== 'ok' && oversight.agents[a.id])
  return (
    <>
      {attention.length > 0 && (
        <ul className="attention" aria-label="Agents that need attention">
          {attention.map((a) => {
            const o = oversight.agents[a.id]
            return (
              <li key={a.id} className={`attention-item avd-${o.verdict}`}>
                <b>
                  {a.name}: {VERDICT_LABEL[o.verdict].toLowerCase()}
                </b>
                {o.fix_suggestion && <span>{o.fix_suggestion}</span>}
              </li>
            )
          })}
        </ul>
      )}
      <div className="table-wrap">
        <table className="scorecard">
          <caption className="sr-only">Scores from 1 to 5 for each agent on each criterion</caption>
          <thead>
            <tr>
              <th scope="col">Agent</th>
              {CRITERIA.map(([k, label]) => (
                <th scope="col" key={k}>
                  {label}
                </th>
              ))}
              <th scope="col">Overall</th>
              <th scope="col">Verdict</th>
              <th scope="col">Flags</th>
            </tr>
          </thead>
          <tbody>
            {agents.map((a) => {
              const o = oversight.agents[a.id]
              if (!o) return null
              const idle = o.metrics.state === 'idle'
              return (
                <tr key={a.id} className={`row-${o.verdict} ${selected === a.id ? 'is-selected' : ''}`}>
                  <th scope="row">
                    <button className="link-btn" onClick={() => onSelect(a.id)}>
                      {a.name}
                    </button>
                  </th>
                  {CRITERIA.map(([k]) => (
                    <td key={k}>
                      {o.scores ? (
                        <span className={`score score-${scoreTone(o.scores[k].score)}`} title={o.scores[k].rationale}>
                          {o.scores[k].score}
                        </span>
                      ) : (
                        <span className="muted">{idle ? 'Not run' : 'No score'}</span>
                      )}
                    </td>
                  ))}
                  <td>{o.overall !== null ? <span className={`score score-${scoreTone(o.overall)}`}>{o.overall}</span> : '–'}</td>
                  <td>
                    <Chip verdict={o.verdict} />
                  </td>
                  <td>
                    <FlagCounts flags={o.flags} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="adm-foot">
        Scored by {oversight.judge_model} on {new Date(oversight.evaluated_at).toLocaleString()}. Hover a score for the
        reason, or open an agent for all four.
      </p>
    </>
  )
}

function FlagCounts({ flags }: { flags: Flag[] }) {
  if (!flags.length) return <span className="muted">None</span>
  return (
    <span className="flag-counts">
      {SEVERITIES.map((s) => {
        const n = flags.filter((f) => f.severity === s).length
        return n ? (
          <span key={s} className={`asev asev-${s}`}>
            {n} {SEVERITY_LABEL[s].toLowerCase()}
          </span>
        ) : null
      })}
    </span>
  )
}

function Flags({ agents, oversight, onEvidence }: {
  agents: AgentMeta[]
  oversight: Oversight
  onEvidence: (agent: string, seq: number) => void
}) {
  const names = Object.fromEntries(agents.map((a) => [a.id, a.name]))
  const all = Object.values(oversight.agents).flatMap((o) => o.flags)
  return (
    <section className="adm-panel" aria-labelledby="flags-h">
      <h2 id="flags-h">Guardrail flags</h2>
      {all.length === 0 && <p className="muted">No flags. Every guardrail check passed.</p>}
      {SEVERITIES.map((s) => {
        const items = all.filter((f) => f.severity === s)
        if (!items.length) return null
        return (
          <div key={s} className="flag-group">
            <h3 className={`sev-title asev-${s}`}>
              {SEVERITY_LABEL[s]} ({items.length})
            </h3>
            <ul className="flag-list">
              {items.map((f, i) => (
                <li key={i} className={`flag flag-${s}`}>
                  <div className="flag-top">
                    <span className="flag-agent">{names[f.agent]}</span>
                    <span className="flag-msg">{f.message}</span>
                  </div>
                  <div className="flag-evidence">
                    {f.evidence.seqs.slice(0, 8).map((q) => (
                      <button key={q} className="evidence-btn" onClick={() => onEvidence(f.agent, q)}>
                        Event {q}
                      </button>
                    ))}
                    {f.evidence.urls.slice(0, 6).map((u) => (
                      <a key={u} className="evidence-link" href={u} target="_blank" rel="noreferrer">
                        {host(u).host}
                        <span>{host(u).path.slice(0, 40)}</span>
                      </a>
                    ))}
                    {f.evidence.notes.slice(0, 5).map((n) => (
                      <span key={n} className="evidence-note">
                        {n.slice(0, 140)}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </section>
  )
}

function Drilldown({ agents, detail, oversight, agent, onAgent, focusSeq }: {
  agents: AgentMeta[]
  detail: Detail
  oversight: Oversight | null
  agent: string | null
  onAgent: (id: string) => void
  focusSeq: number | null
}) {
  const elapsed = detail.events.length ? detail.events[detail.events.length - 1].t : 0
  const stats = useMemo(() => summarize(agents, detail.events, elapsed), [agents, detail.events, elapsed])
  const overseerEvents = detail.events.filter((e) => e.agent === 'overseer')
  const current = agent ?? agents[0]?.id
  const meta = [...agents, OVERSEER].find((a) => a.id === current)
  const s = stats.get(current)
  const o = oversight?.agents[current]
  const all = [...stats.values()]
  const max = (f: (x: NonNullable<typeof s>) => number) => Math.max(...all.map(f), 1)

  if (!meta) return null
  return (
    <section className="adm-panel drill-wrap" aria-labelledby="drill-h">
      <h2 id="drill-h">Agent drill-down</h2>
      <div className="drill-tabs" role="group" aria-label="Choose an agent">
        {agents.map((a) => (
          <button key={a.id} className={`tab-btn ${current === a.id ? 'is-selected' : ''}`} aria-pressed={current === a.id}
            onClick={() => onAgent(a.id)}>
            {a.name}
            {oversight?.agents[a.id] && oversight.agents[a.id].verdict !== 'ok' && (
              <i className={`dot dot-${oversight.agents[a.id].verdict}`} aria-label={oversight.agents[a.id].verdict} />
            )}
          </button>
        ))}
        {overseerEvents.length > 0 && (
          <button className={`tab-btn ${current === 'overseer' ? 'is-selected' : ''}`} aria-pressed={current === 'overseer'}
            onClick={() => onAgent('overseer')}>
            Overseer
          </button>
        )}
      </div>

      <div className="drill">
        <header className="insp-head">
          <div>
            <h2>{meta.name}</h2>
            <p>{meta.role}</p>
          </div>
          {o && <Chip verdict={o.verdict} />}
        </header>

        {current === 'overseer' ? (
          <TraceBox agents={[...agents, OVERSEER]} events={overseerEvents} focus={focusSeq} />
        ) : (
          s && (
            <div className="drill-cols">
              <div>
                <Bars
                  rows={[
                    { label: 'Time working', value: `${duration(s, elapsed).toFixed(1)}s`, frac: duration(s, elapsed) / max((x) => duration(x, elapsed)), tone: 'live' },
                    { label: 'Web searches', value: String(s.searches), frac: s.searches / max((x) => x.searches), tone: 'live' },
                    { label: 'Pages read', value: String(s.reads), frac: s.reads / max((x) => x.reads), tone: 'live' },
                    { label: 'Failed calls', value: String(s.failed), frac: s.failed / max((x) => x.failed), tone: 'err' },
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
                {o?.scores && (
                  <>
                    <h3 className="insp-trace-title">Why these scores</h3>
                    <dl className="rationale">
                      {CRITERIA.map(([k, label]) => (
                        <div key={k}>
                          <dt>
                            {label} <b className={`score score-${scoreTone(o.scores![k].score)}`}>{o.scores![k].score}</b>
                          </dt>
                          <dd>{o.scores![k].rationale}</dd>
                        </div>
                      ))}
                    </dl>
                    {o.fix_suggestion && (
                      <p className="fix">
                        <b>Fix next:</b> {o.fix_suggestion}
                      </p>
                    )}
                  </>
                )}
                {o?.judge_error && <p className="fix">The judge could not score this agent: {o.judge_error}</p>}
              </div>
              <div>
                <h3 className="drill-trace-title">Trace</h3>
                <TraceBox agents={agents} events={s.events} focus={focusSeq} />
              </div>
            </div>
          )
        )}
      </div>
    </section>
  )
}

function TraceBox({ agents, events, focus }: { agents: AgentMeta[]; events: RunEvent[]; focus: number | null }) {
  return (
    <div className="trace-box">
      <TraceList agents={agents} events={events} showAgent={false} highlight={focus} />
    </div>
  )
}

function FixNext({ summary, onPick }: { summary: AdminSummary | null; onPick: (id: string) => void }) {
  if (!summary) return null
  return (
    <section className="adm-panel fix-next" aria-labelledby="fix-h">
      <h2 id="fix-h">Fix next</h2>
      {summary.runs_evaluated === 0 ? (
        <p className="muted">Nothing to compare yet. Trends appear once a run has been scored.</p>
      ) : (
        <>
          <p className="muted">
            Across {summary.runs_evaluated} scored run{summary.runs_evaluated === 1 ? '' : 's'}, weakest agents first.
          </p>
          <div className="fix-grid">
            <ol className="fix-agents">
              {summary.agents.filter((a) => a.runs > 0).map((a) => (
                <li key={a.id} className="fix-agent">
                  <div className="fix-agent-top">
                    <b>{a.name}</b>
                    <span className={`score score-${a.overall === null ? 'mid' : scoreTone(a.overall)}`}>{a.overall ?? '–'}</span>
                  </div>
                  <p className="fix-meta">
                    {CRITERIA.map(([k, label]) => `${label.split(' ')[0].toLowerCase()} ${a.scores[k] ?? '–'}`).join(', ')}
                  </p>
                  <p className="fix-meta">
                    {a.verdicts.rogue} rogue, {a.verdicts.watch} watch, {a.verdicts.ok} OK
                    {a.tokens !== null && `, ${fmt(a.tokens)} tokens a run`}
                    {a.duration !== null && `, ${Math.round(a.duration)}s`}
                  </p>
                  {a.fixes.map((f) => (
                    <p key={f.run_id} className="fix-text">
                      {f.text}{' '}
                      <button className="link-btn" onClick={() => (onPick(f.run_id), window.scrollTo({ top: 0, behavior: 'smooth' }))}>
                        See run
                      </button>
                    </p>
                  ))}
                </li>
              ))}
            </ol>
            <div>
              <h3>Recurring flags</h3>
              {summary.top_flags.length === 0 ? (
                <p className="muted">No flags across these runs.</p>
              ) : (
                <ul className="flag-list">
                  {summary.top_flags.map((f) => (
                    <li key={f.agent + f.code} className={`flag flag-${f.severity}`}>
                      <div className="flag-top">
                        <span className="flag-agent">{f.agent_name}</span>
                        <span className="flag-msg">{f.message}</span>
                      </div>
                      <p className="fix-meta">
                        {SEVERITY_LABEL[f.severity]}, in {f.runs} run{f.runs === 1 ? '' : 's'}, {f.count} time{f.count === 1 ? '' : 's'}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  )
}
