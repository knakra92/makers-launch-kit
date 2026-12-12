import { host } from './Results'
import type { AgentMeta, RunEvent } from './types'

const KIND_LABEL: Record<RunEvent['kind'], string> = {
  status: 'Status',
  tool_call: 'Tool call',
  tool_result: 'Result',
  thinking: 'Reasoning',
  turn: 'Model turn',
  artifact: 'Handed in',
  error: 'Error',
}

// Newest first. Shows the agent name only when the list mixes agents.
export function TraceList({ agents, events, showAgent, highlight }: {
  agents: AgentMeta[]
  events: RunEvent[]
  showAgent: boolean
  highlight?: number | null
}) {
  const names = Object.fromEntries(agents.map((a) => [a.id, a.name]))
  const shown = events.filter((e) => e.stage !== 'queued').slice().reverse()

  if (shown.length === 0) return <p className="trace-empty">Steps appear here as soon as work starts.</p>

  return (
    <ol className="trace-list">
      {shown.map((e) => {
        const urls = (e.data?.urls as string[] | undefined) ?? []
        const domains = e.data?.domains as string[] | null | undefined
        return (
          <li key={e.seq} id={`ev-${e.seq}`} className={`trace-item kind-${e.kind} ${highlight === e.seq ? 'is-focus' : ''}`}>
            <div className="trace-meta">
              <span className="trace-t">{e.t.toFixed(1)}s</span>
              {showAgent && <span>{names[e.agent] ?? 'Run'}</span>}
              <span className="trace-kind">{KIND_LABEL[e.kind]}</span>
            </div>
            <p className="trace-title">{e.title}</p>
            {domains && <p className="guard">Locked to {domains.join(', ')}</p>}
            {e.kind === 'thinking' && e.detail ? (
              <details>
                <summary>Show reasoning</summary>
                <p className="trace-detail">{e.detail}</p>
              </details>
            ) : e.kind === 'tool_result' && urls.length ? (
              <ul className="trace-urls">
                {urls.slice(0, 6).map((u) => (
                  <li key={u}>
                    <a href={u} target="_blank" rel="noreferrer">
                      {host(u).host}
                      <span>{host(u).path.slice(0, 48)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : e.detail && e.kind !== 'tool_result' ? (
              <p className="trace-detail">{e.detail}</p>
            ) : null}
          </li>
        )
      })}
    </ol>
  )
}
