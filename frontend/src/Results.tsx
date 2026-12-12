import { useState } from 'react'
import type { Listing, RunResult } from './types'

export function host(u: string) {
  try {
    const url = new URL(u)
    return { host: url.hostname.replace(/^www\./, ''), path: url.pathname }
  } catch {
    return { host: u, path: '' }
  }
}

function Source({ url }: { url: string }) {
  if (!url) return <span className="muted">No source</span>
  return (
    <a className="source" href={url} target="_blank" rel="noreferrer">
      {host(url).host}
    </a>
  )
}

const TABS = [
  ['listing', 'Listings'],
  ['claims', 'Claim check'],
  ['market', 'Pricing'],
  ['compliance', 'Rules'],
  ['launch', 'Start selling'],
  ['video', 'Assembly video'],
] as const
type Tab = (typeof TABS)[number][0]

function ready(tab: Tab, r: RunResult) {
  return {
    listing: !!(r.verification || r.draft_listing),
    claims: !!r.verification,
    market: !!r.market,
    compliance: !!r.compliance,
    launch: !!r.launch,
    video: !!r.video_url,
  }[tab]
}

export function Results({ result }: { result: RunResult }) {
  const [tab, setTab] = useState<Tab>(() => {
    const t = new URLSearchParams(location.search).get('tab')
    return TABS.some(([id]) => id === t) ? (t as Tab) : 'listing'
  })
  return (
    <section className="results" aria-label="Launch kit">
      <div className="tabs" role="tablist">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            className={`tab ${ready(id, result) ? 'is-ready' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="tab-body">
        {tab === 'listing' && <ListingView result={result} />}
        {tab === 'claims' && <ClaimsView result={result} />}
        {tab === 'market' && <MarketView result={result} />}
        {tab === 'compliance' && <ComplianceView result={result} />}
        {tab === 'launch' && <LaunchView result={result} />}
        {tab === 'video' && <VideoView result={result} />}
      </div>
    </section>
  )
}

function Pending({ what }: { what: string }) {
  return <p className="pending">{what} will appear here when its agent hands in.</p>
}

function ListingView({ result }: { result: RunResult }) {
  const [market, setMarket] = useState<'etsy' | 'amazon' | 'shopify'>('etsy')
  const verified = result.verification?.revised
  const l: Listing | undefined = verified ?? result.draft_listing
  if (!l) return <Pending what="Your listings" />
  return (
    <div className="listing">
      <div className="listing-bar">
        <div className="seg" role="radiogroup" aria-label="Marketplace">
          {(['etsy', 'amazon', 'shopify'] as const).map((m) => (
            <button key={m} role="radio" aria-checked={market === m} onClick={() => setMarket(m)}>
              {m[0].toUpperCase() + m.slice(1)}
            </button>
          ))}
        </div>
        <span className={verified ? 'badge ok' : 'badge'}>{verified ? 'Verified draft' : 'Unverified draft'}</span>
        {l.price_usd != null && <span className="price">${l.price_usd}</span>}
      </div>
      {market === 'etsy' && (
        <article className="copy">
          <h3>{l.etsy.title}</h3>
          <p className="prose">{l.etsy.description}</p>
          <ul className="tags">
            {l.etsy.tags.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </article>
      )}
      {market === 'amazon' && (
        <article className="copy">
          <h3>{l.amazon.title}</h3>
          <ul className="bullets">
            {l.amazon.bullets.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
          <p className="prose">{l.amazon.description}</p>
          <p className="muted">Search terms: {l.amazon.search_terms}</p>
        </article>
      )}
      {market === 'shopify' && (
        <article className="copy">
          <h3>{l.shopify.title}</h3>
          <p className="prose">{l.shopify.description}</p>
          <div className="serp">
            <span className="serp-title">{l.shopify.seo_title}</span>
            <span className="serp-desc">{l.shopify.seo_description}</span>
          </div>
        </article>
      )}
    </div>
  )
}

const STATUS_LABEL = { supported: 'Supported', unsupported: 'Removed', needs_qualifier: 'Reworded' }

function ClaimsView({ result }: { result: RunResult }) {
  const v = result.verification
  if (!v) return <Pending what="The claim check" />
  const order = { unsupported: 0, needs_qualifier: 1, supported: 2 }
  const rows = [...v.verdicts].sort((a, b) => order[a.status] - order[b.status])
  const changed = rows.filter((r) => r.status !== 'supported').length
  return (
    <div>
      <p className="lede">
        The verifier checked {rows.length} claims in the draft against the manual and official sources, and changed{' '}
        {changed}.
      </p>
      <ul className="verdicts">
        {rows.map((r, i) => (
          <li key={i} className={`verdict v-${r.status}`}>
            <span className="v-status">{STATUS_LABEL[r.status]}</span>
            <div>
              <p className={r.status === 'unsupported' ? 'v-claim struck' : 'v-claim'}>{r.claim}</p>
              <p className="muted">
                {r.where}. {r.evidence}
              </p>
              {r.status !== 'supported' && r.fix && <p className="v-fix">{r.fix}</p>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function MarketView({ result }: { result: RunResult }) {
  const m = result.market
  if (!m) return <Pending what="Pricing research" />
  const priced = m.comparables.filter((c) => c.price_usd != null) as (typeof m.comparables[number] & {
    price_usd: number
  })[]
  const all = [...priced.map((c) => c.price_usd), m.price_band.low ?? 0, m.price_band.high ?? 0]
  const max = Math.max(...all) * 1.1 || 1
  const x = (v: number) => `${(v / max) * 100}%`
  const { low, high, suggested } = m.price_band
  return (
    <div className="market">
      <div className="price-axis" aria-label="Comparable prices">
        {low != null && high != null && (
          <div className="band" style={{ left: x(low), width: `calc(${x(high)} - ${x(low)})` }}>
            <span>
              ${low}–${high}
            </span>
          </div>
        )}
        {priced.map((c, i) => (
          <a
            key={i}
            className="comp-dot"
            href={c.url}
            target="_blank"
            rel="noreferrer"
            style={{ left: x(c.price_usd), top: `${18 + (i % 4) * 14}px` }}
            title={`${c.title}: $${c.price_usd}`}
          />
        ))}
        {suggested != null && (
          <div className="suggested" style={{ left: x(suggested) }}>
            <span>Suggested ${suggested}</span>
          </div>
        )}
        <div className="axis-ticks">
          <span>$0</span>
          <span>${Math.round(max)}</span>
        </div>
      </div>
      <p className="prose">{m.price_band.rationale}</p>
      <table className="comps">
        <thead>
          <tr>
            <th>Comparable</th>
            <th>Seller</th>
            <th className="num">Price</th>
          </tr>
        </thead>
        <tbody>
          {m.comparables.map((c, i) => (
            <tr key={i}>
              <td>
                <a href={c.url} target="_blank" rel="noreferrer">
                  {c.title}
                </a>
                <span className="muted block">{c.notes}</span>
              </td>
              <td>{c.seller}</td>
              <td className="num">{c.price_usd != null ? `$${c.price_usd}` : 'n/a'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="sub">Words buyers search for</h3>
      <ul className="tags">
        {m.buyer_keywords.map((k) => (
          <li key={k}>{k}</li>
        ))}
      </ul>
    </div>
  )
}

function ComplianceView({ result }: { result: RunResult }) {
  const c = result.compliance
  if (!c) return <Pending what="Applicable rules" />
  const order = { must: 0, should: 1, info: 2 }
  return (
    <div>
      <p className="lede">Found only on official government sites. Guidance, not legal advice.</p>
      <ul className="rules">
        {[...c.rules]
          .sort((a, b) => order[a.severity] - order[b.severity])
          .map((r, i) => (
            <li key={i} className={`rule sev-${r.severity}`}>
              <span className="sev">{{ must: 'Required', should: 'Recommended', info: 'Good to know' }[r.severity]}</span>
              <div>
                <h3>{r.rule}</h3>
                <p>{r.action_required}</p>
                <p className="muted">{r.applies_because}</p>
                {r.quote && (
                  <blockquote>
                    “{r.quote}” <Source url={r.source_url} />
                  </blockquote>
                )}
              </div>
            </li>
          ))}
      </ul>
      {c.claim_flags.length > 0 && (
        <>
          <h3 className="sub">Claims to be careful with</h3>
          <ul className="flags">
            {c.claim_flags.map((f, i) => (
              <li key={i}>
                <strong>{f.claim}</strong> <span className={`risk risk-${f.risk}`}>{f.risk} risk</span>
                <p>
                  {f.guidance} <Source url={f.source_url} />
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
      {c.not_confirmed.length > 0 && (
        <p className="muted">Could not confirm: {c.not_confirmed.join('; ')}</p>
      )}
    </div>
  )
}

function LaunchView({ result }: { result: RunResult }) {
  const l = result.launch
  if (!l) return <Pending what="Your start-selling steps" />
  return (
    <div>
      <ol className="steps">
        {l.steps.map((s, i) => (
          <li key={i}>
            <h3>{s.step}</h3>
            <p>{s.how}</p>
            <p className="muted">
              {s.agency}. {s.cost_or_timing} <Source url={s.source_url} />
            </p>
          </li>
        ))}
      </ol>
      <div className="two-col">
        <div>
          <h3 className="sub">Where to sell locally</h3>
          <ul className="plain">
            {l.sales_channels.map((c, i) => (
              <li key={i}>
                <a href={c.url} target="_blank" rel="noreferrer">
                  {c.name}
                </a>{' '}
                <span className="muted">({c.kind})</span>
                <p>{c.why}</p>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="sub">Funding to look at</h3>
          <ul className="plain">
            {l.funding.map((f, i) => (
              <li key={i}>
                <a href={f.url} target="_blank" rel="noreferrer">
                  {f.program}
                </a>
                <p>
                  {f.fit} <span className="muted">{f.status}</span>
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

function VideoView({ result }: { result: RunResult }) {
  const sb = result.storyboard
  return (
    <div className="video">
      {result.video_url ? (
        <video src={result.video_url} controls playsInline />
      ) : (
        <Pending what="The Blender-rendered assembly video" />
      )}
      {sb && (
        <ol className="scenes">
          {sb.scenes.map((s) => (
            <li key={s.step_number}>
              {result.pages?.[s.page - 1] && <img src={result.pages[s.page - 1]} alt={`Manual page ${s.page}`} />}
              <div>
                <h3>{s.caption}</h3>
                <p className="muted">{s.narration}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
