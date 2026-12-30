import { createRef, useImperativeHandle, useState } from 'react'
import { flushSync } from 'react-dom'
// Controllers read layout and move focus immediately after publishing a snapshot.
export function createView<T>() {
  const handle = createRef<(snapshot: T | null) => void>()
  function useSnapshot() {
    const [snapshot, set] = useState<T | null>(null)
    useImperativeHandle(handle, () => set, [])
    return snapshot
  }
  function publish(snapshot: T | null) {
    const update = handle.current
    if (!update) throw Error('View not mounted')
    flushSync(() => update(snapshot))
  }
  return { useSnapshot, publish }
}
