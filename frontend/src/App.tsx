import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import { AgentInspector, AgentList } from './AgentInspector'
import { AgentOrbit } from './AgentOrbit'
import { Results } from './Results'
import { summarize } from './stats'
import type { AgentMeta } from './types'
import { useRun } from './useRun'

const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

export default function App() {
  const [meta, setMeta] = useState<{ agents: AgentMeta[]; stages: string[] } | null>(null)
  const [runId, setRunId] = useState<string | null>(() => new URLSearchParams(location.search).get('run'))
  const [selected, setSelected] = useState<string | null>(() => new URLSearchParams(location.search).get('agent'))
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { events, result, status } = useRun(runId)

  useEffect(() => {
    fetch('/api/meta')
      .then((r) => r.json())
      .then(setMeta)
      .catch(() => setError('The backend is not reachable on port 8000. Start it with ./run.sh, then reload.'))
  }, [])

  async function start(body: FormData | null) {
    setStarting(true)
    setError(null)
    setSelected(null)
    try {
      const res = await fetch(body ? '/api/runs' : '/api/runs/demo', { method: 'POST', body })
      if (!res.ok) throw new Error((await res.json()).detail ?? res.statusText)
      const id = (await res.json()).run_id
      history.replaceState(null, '', `?run=${id}`)
      setRunId(id)
    } catch (e) {
      setError(`Couldn't start the kit: ${(e as Error).message}`)
    } finally {
      setStarting(false)
    }
  }

  function reset() {
    history.replaceState(null, '', location.pathname)
    setRunId(null)
    setSelected(null)
  }

  const searches = events.filter((e) => e.kind === 'tool_call' && e.stage === 'search').length
  const reads = events.filter((e) => e.kind === 'tool_call' && e.stage === 'extract').length
  const elapsed = events.length ? events[events.length - 1].t : 0
  const stats = meta ? summarize(meta.agents, events, elapsed) : new Map()

  return (
    <div className="page">
      <nav className="topbar">
        <a className="wordmark" href="/" onClick={(e) => (e.preventDefault(), reset())}>
          <Mark />
          Maker Launch Kit
        </a>
        <div className="topbar-right">
          <a className="nav-link" href="/admin">
            Admin
          </a>
          {runId && (
            <div className="run-pill" aria-live="polite">
              <span className={`pulse status-${status}`} />
              {status === 'running' ? 'Building' : status === 'done' ? 'Kit ready' : 'Stopped'}
              <span className="run-stats">
                {Math.round(elapsed)}s, {searches} searches, {reads} pages read
              </span>
            </div>
          )}
        </div>
      </nav>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {!runId ? (
        <Intake disabled={starting || !meta} onStart={start} />
      ) : (
        <header className="run-head">
          <div>
            <p className="run-file">{result.profile ? result.profile.category : 'Reading your manual'}</p>
            <h1>{result.profile?.product_name ?? 'Building your launch kit'}</h1>
          </div>
          <button className="btn quiet" onClick={reset}>
            Start another kit
          </button>
        </header>
      )}

      {meta && runId && (
        <main>
          <section className="mission" aria-label="Agent observability">
            <AgentList agents={meta.agents} stats={stats} selected={selected} onSelect={setSelected} now={elapsed} />
            <div className="mission-center">
              <AgentOrbit
                agents={meta.agents}
                stats={stats}
                selected={selected}
                onSelect={setSelected}
                runStatus={status}
                elapsed={elapsed}
              />
              <Legend />
            </div>
            <AgentInspector
              agents={meta.agents}
              stats={stats}
              selected={selected}
              events={events}
              now={elapsed}
              onClose={() => setSelected(null)}
            />
          </section>

          <Results result={result} />
        </main>
      )}
    </div>
  )
}

function Intake({ disabled, onStart }: { disabled: boolean; onStart: (body: FormData | null) => void }) {
  const manualRef = useRef<HTMLInputElement>(null)
  const [manual, setManual] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)

  function onDrop(e: DragEvent) {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files[0]
    if (!file || !manualRef.current) return
    const dt = new DataTransfer()
    dt.items.add(file)
    manualRef.current.files = dt.files
    setManual(file.name)
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    onStart(new FormData(e.currentTarget))
  }

  return (
    <section className="hero">
      <div className="hero-copy">
        <h1>Turn your assembly manual into a launch kit.</h1>
        <p className="hero-sub">
          Drop in the PDF. Agents price your product against live listings, check the rules it has to follow, write
          listings with every claim verified, and animate the assembly in 3D.
        </p>

        <form className="intake" onSubmit={onSubmit}>
          <label
            className={`drop ${dragging ? 'is-over' : ''} ${manual ? 'has-file' : ''}`}
            onDragOver={(e) => (e.preventDefault(), setDragging(true))}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <input
              ref={manualRef}
              type="file"
              name="manual"
              accept="application/pdf"
              required
              onChange={(e) => setManual(e.target.files?.[0]?.name ?? null)}
            />
            <span className="drop-title">{manual ?? 'Drop your assembly manual here'}</span>
            <span className="drop-sub">{manual ? 'Click to choose a different PDF' : 'or click to choose a PDF'}</span>
          </label>

          <div className="fields">
            <label className="field">
              <span>Product photo</span>
              <input type="file" name="photo" accept="image/*" />
            </label>
            <label className="field">
              <span>Where you sell from</span>
              <input name="city" defaultValue="Detroit, MI" />
            </label>
            <label className="field wide">
              <span>Anything buyers should know</span>
              <input name="notes" placeholder="Made by hand in our Corktown shop" />
            </label>
          </div>

          <div className="actions">
            <button type="submit" className="btn primary" disabled={disabled}>
              Build my launch kit
            </button>
            <button type="button" className="btn quiet" disabled={disabled} onClick={() => onStart(null)}>
              Try it with a sample step stool
            </button>
          </div>
        </form>
      </div>

      <figure className="hero-video">
        <video
          src="/sample-assembly.mp4"
          poster="/sample-assembly.jpg"
          muted
          loop
          playsInline
          autoPlay={!reducedMotion}
          controls={reducedMotion}
        />
        <figcaption>Rendered in Blender from the sample stool's four-page manual.</figcaption>
      </figure>
    </section>
  )
}

function Legend() {
  return (
    <ul className="legend" aria-label="Legend">
      <li>
        <i className="sw sw-live" /> Working now
      </li>
      <li>
        <i className="sw sw-done" /> Done
      </li>
      <li>
        <i className="sw sw-wait" /> Waiting
      </li>
      <li>
        <b className="sw-num">6</b> Web searches and page reads
      </li>
      <li>Lines show which agent's output feeds which. Click an agent for its trace.</li>
    </ul>
  )
}

function Mark() {
  // An exploded box: the product's core idea in one glyph.
  return (
    <svg className="mark" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="12" width="8" height="8" rx="1.5" fill="#d9b88c" />
      <rect x="13" y="12" width="8" height="8" rx="1.5" fill="#d9b88c" />
      <rect x="6" y="2.5" width="12" height="6" rx="1.5" fill="#2973fa" />
    </svg>
  )
}
