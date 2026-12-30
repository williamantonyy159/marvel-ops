// Local, bounded diagnostics. Never keep error objects, URLs, identities or form values.
export function installDiagnostics(runtime: Window & typeof globalThis) {
  const { performance, PerformanceObserver, Element } = runtime
  ;('use strict')
  type Entry = { kind: string; at: number; ms?: number }
  const events: Entry[] = []
  const categories = new Set([
    'script',
    'asset',
    'promise',
    'access',
    'listener',
    'save',
    'boot',
    'render',
    'paint',
    'long-task',
  ])
  const record = (kind: string, ms?: number) => {
    if (!categories.has(kind)) return
    if (events.length === 50) events.shift()
    const entry: Entry = { kind, at: Math.round(performance.now()) }
    if (ms !== undefined && Number.isFinite(ms)) entry.ms = Math.round(ms)
    events.push(entry)
  }
  const diagnostics = Object.freeze({ record, snapshot: () => events.map((e) => ({ ...e })) })
  runtime.addEventListener(
    'error',
    (e) => {
      if (e.target === runtime) record('script')
      else if (e.target instanceof Element && ['SCRIPT', 'LINK'].includes(e.target.tagName))
        record('asset')
    },
    true,
  )
  runtime.addEventListener('unhandledrejection', () => record('promise'))
  runtime.addEventListener('load', () => record('boot', performance.now()), { once: true })
  if (PerformanceObserver) {
    for (const type of ['paint', 'longtask']) {
      if (!PerformanceObserver.supportedEntryTypes?.includes(type)) continue
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (type === 'paint') record('paint', entry.startTime)
          else if (entry.duration >= 200) record('long-task', entry.duration)
        }
      }).observe({ type, buffered: true })
    }
  }
  return diagnostics
}
