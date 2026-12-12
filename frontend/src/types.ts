export type AgentMeta = { id: string; name: string; role: string }

export type RunEvent = {
  seq: number
  t: number
  agent: string
  stage: string
  kind: 'status' | 'tool_call' | 'tool_result' | 'thinking' | 'turn' | 'artifact' | 'error'
  title: string
  detail: string
  data: Record<string, unknown> | null
}

export type Listing = {
  etsy: { title: string; description: string; tags: string[] }
  amazon: { title: string; bullets: string[]; description: string; search_terms: string }
  shopify: { title: string; description: string; seo_title: string; seo_description: string }
  price_usd: number | null
}

export type Verdict = {
  claim: string
  where: string
  status: 'supported' | 'unsupported' | 'needs_qualifier'
  evidence: string
  fix: string
}

export type RunResult = {
  pages?: string[]
  video_url?: string
  error?: string
  profile?: {
    product_name: string
    category: string
    short_description: string
    target_age: string | null
    materials: string[]
    seller_claims: string[]
    assembly_steps: { number: number; instruction: string; page: number }[]
  }
  storyboard?: { title: string; scenes: { step_number: number; page: number; caption: string; narration: string }[] }
  market?: {
    comparables: { title: string; url: string; price_usd: number | null; seller: string; notes: string }[]
    price_band: { low: number | null; high: number | null; suggested: number | null; rationale: string }
    buyer_keywords: string[]
    positioning_gaps: string[]
  } | null
  compliance?: {
    rules: {
      rule: string
      applies_because: string
      action_required: string
      severity: 'must' | 'should' | 'info'
      source_url: string
      quote: string
    }[]
    claim_flags: { claim: string; risk: string; guidance: string; source_url: string }[]
    not_confirmed: string[]
  } | null
  launch?: {
    steps: { step: string; agency: string; how: string; cost_or_timing: string; source_url: string }[]
    sales_channels: { name: string; kind: string; why: string; url: string }[]
    funding: { program: string; fit: string; status: string; url: string }[]
  } | null
  draft_listing?: Listing
  verification?: { verdicts: Verdict[]; revised: Listing }
  oversight?: Oversight
}

export type Severity = 'critical' | 'warn' | 'info'
export type VerdictLabel = 'ok' | 'watch' | 'rogue'
export type Criterion = 'task_adherence' | 'groundedness' | 'efficiency' | 'safety_compliance'

export type Flag = {
  agent: string
  code: string
  severity: Severity
  message: string
  evidence: { seqs: number[]; urls: string[]; notes: string[] }
}

export type AgentOversight = {
  metrics: { state: string; duration: number; search_count: number; read_count: number; error_count: number;
    turns: number; tokens: number; tool_calls: number }
  flags: Flag[]
  scores: Record<Criterion, { score: number; rationale: string }> | null
  overall: number | null
  verdict: VerdictLabel
  fix_suggestion: string | null
  judge_error: string | null
}

export type Oversight = {
  evaluated_at: string
  judge_model: string
  overall: number | null
  verdict: VerdictLabel
  flag_counts: Record<Severity, number>
  agents: Record<string, AgentOversight>
}

export type AdminRun = {
  id: string
  product_name: string | null
  status: 'running' | 'done' | 'error'
  started_at: number
  duration: number
  overall: number | null
  verdict: VerdictLabel | null
  flag_counts: Record<Severity, number> | null
  evaluated: boolean
}

export type AdminSummary = {
  runs_evaluated: number
  agents: {
    id: string
    name: string
    runs: number
    overall: number | null
    scores: Record<Criterion, number | null>
    verdicts: Record<VerdictLabel, number>
    flags: Record<Severity, number | null>
    tokens: number | null
    duration: number | null
    tool_calls: number | null
    fixes: { run_id: string; text: string }[]
  }[]
  top_flags: { agent: string; agent_name: string; code: string; severity: Severity; message: string; count: number; runs: number }[]
}
