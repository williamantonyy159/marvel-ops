// Use a separate cache for each result type, keyed by live subscription.
export function concurrentReads<T>() {
  const pending = new WeakMap<object, Promise<T>>()
  return (scope: object, load: () => Promise<T>) => {
    const active = pending.get(scope)
    if (active) return active
    const request = Promise.resolve(load()).finally(() => pending.delete(scope))
    pending.set(scope, request)
    return request
  }
}
