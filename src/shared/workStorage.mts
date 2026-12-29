export interface Clock {
  ms: number
  start: number | null
}
export interface Draft {
  at: number
  expires: number
  revision: string | null
  values: Record<string, string | boolean | undefined>
}
export const ttl = 24 * 60 * 60 * 1000
export function prefixFor(project: string | undefined, uid: string | undefined) {
  return uid && project
    ? 'mops.work.' + encodeURIComponent(project) + '.' + encodeURIComponent(uid) + '.'
    : ''
}
export function parseClock(value: unknown): Clock | null {
  if (!value || typeof value !== 'object' || !('ms' in value) || !('start' in value)) return null
  const { ms, start } = value
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return null
  if (start !== null && (typeof start !== 'number' || !Number.isFinite(start) || start < 0))
    return null
  return { ms, start }
}
export function parseDraft(value: unknown): Draft | null {
  if (
    !value ||
    typeof value !== 'object' ||
    !('at' in value) ||
    !('expires' in value) ||
    !('revision' in value) ||
    !('values' in value)
  )
    return null
  const { at, expires, revision, values } = value
  if (
    typeof at !== 'number' ||
    typeof expires !== 'number' ||
    !Number.isFinite(at) ||
    !Number.isFinite(expires) ||
    !(revision === null || typeof revision === 'string') ||
    !values ||
    typeof values !== 'object' ||
    Array.isArray(values)
  )
    return null
  const fields: Draft['values'] = {}
  for (const [key, v] of Object.entries(values)) {
    if (typeof v !== 'string' && typeof v !== 'boolean') return null
    fields[key] = v
  }
  return { at, expires, revision, values: fields }
}
export function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const data: unknown = JSON.parse(raw)
    if (
      data &&
      typeof data === 'object' &&
      'expires' in data &&
      typeof data.expires === 'number' &&
      data.expires <= Date.now()
    ) {
      localStorage.removeItem(key)
      return null
    }
    return data
  } catch {
    return null
  }
}
export function write(key: string, value: Clock | Draft | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
