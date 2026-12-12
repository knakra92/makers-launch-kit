import type { AgentMeta, RunEvent } from './types'

export type AgentState = 'idle' | 'queued' | 'running' | 'done' | 'error'

export type AgentStats = {
  id: string
  state: AgentState
  first?: number
  end?: number
  last?: RunEvent
  searches: number
  reads: number
  failed: number
  reasoning: number
  turns: number
  tokensIn: number
  tokensOut: number
  spans: Record<string, number> // seconds spent per stage
  events: RunEvent[]
}

export const STAGE_LABELS: Record<string, string> = {
  plan: 'Plan',
  search: 'Search',
  extract: 'Read',
  reason: 'Reason',
  verify: 'Verify',
  output: 'Result',
}

// Data flow between agents, mirroring backend/app/agents.py.
export const EDGES: [string, string][] = [
  ['intake', 'market'],
  ['intake', 'compliance'],
  ['intake', 'launch'],
  ['intake', 'director'],
  ['market', 'copywriter'],
  ['compliance', 'copywriter'],
  ['copywriter', 'verifier'],
  ['director', 'render'],
]

export function summarize(agents: AgentMeta[], events: RunEvent[], now: number) {
  const out = new Map<string, AgentStats>()
  for (const a of agents)
    out.set(a.id, {
      id: a.id, state: 'idle', searches: 0, reads: 0, failed: 0, reasoning: 0, turns: 0,
      tokensIn: 0, tokensOut: 0, spans: {}, events: [],
    })

  for (const e of events) {
    const s = out.get(e.agent)
    if (!s) continue
    const status = e.data?.status as AgentState | undefined
    if (status) s.state = status
    if (e.stage === 'queued') continue

    // Time between an agent's consecutive events is credited to the earlier event's stage,
    // except the wait that ends in a model turn, which is the model reasoning.
    if (s.last) {
      const stage = e.kind === 'turn' ? 'reason' : s.last.stage
      s.spans[stage] = (s.spans[stage] ?? 0) + (e.t - s.last.t)
    }
    s.events.push(e)
    s.last = e
    s.first ??= e.t
    if (status === 'done' || status === 'error') s.end = e.t

    if (e.kind === 'tool_call' && e.stage === 'search') s.searches += 1
    if (e.kind === 'tool_call' && e.stage === 'extract') s.reads += 1
    if (e.kind === 'error') s.failed += 1
    if (e.kind === 'thinking') s.reasoning += 1
    if (e.kind === 'turn') {
      const u = e.data?.usage as { input: number; output: number } | undefined
      s.turns += 1
      s.tokensIn += u?.input ?? 0
      s.tokensOut += u?.output ?? 0
    }
  }
  // A running agent's current stage keeps accruing time until now.
  for (const s of out.values())
    if (s.state === 'running' && s.last) s.spans[s.last.stage] = (s.spans[s.last.stage] ?? 0) + (now - s.last.t)
  return out
}

export function duration(s: AgentStats, now: number) {
  return s.first === undefined ? 0 : (s.end ?? now) - s.first
}
