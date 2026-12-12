import { useEffect, useState } from 'react'
import type { RunEvent, RunResult } from './types'

// Subscribes to a run's SSE stream; refetches the result whenever an agent hands in an artifact.
export function useRun(runId: string | null) {
  const [events, setEvents] = useState<RunEvent[]>([])
  const [result, setResult] = useState<RunResult>({})
  const [status, setStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle')

  useEffect(() => {
    if (!runId) return
    setEvents([])
    setResult({})
    setStatus('running')

    const refresh = () =>
      fetch(`/api/runs/${runId}`)
        .then((r) => r.json())
        .then((r) => setResult(r.result))
        .catch(() => {})

    const source = new EventSource(`/api/runs/${runId}/stream`)
    source.onmessage = (msg) => {
      const e: RunEvent = JSON.parse(msg.data)
      setEvents((prev) => (prev.some((p) => p.seq === e.seq) ? prev : [...prev, e]))
      if (e.kind === 'artifact' || e.kind === 'error') refresh()
    }
    source.addEventListener('end', (msg) => {
      setStatus(JSON.parse((msg as MessageEvent).data).status)
      refresh()
      source.close()
    })
    // Runs live in server memory, so an old link 404s after a backend restart.
    source.onerror = () =>
      fetch(`/api/runs/${runId}`).then((r) => {
        if (r.status === 404) {
          source.close()
          setStatus('error')
        }
      })
    return () => source.close()
  }, [runId])

  return { events, result, status }
}
