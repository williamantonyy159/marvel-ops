// The legacy controllers still address controls by ID. Check the mounted markup at the boundary.
export function element<T extends HTMLElement>(id: string, type: { new (): T }): T {
  const node = document.getElementById(id)
  if (!(node instanceof type)) throw new Error('Missing or invalid control: ' + id)
  return node
}
export const field = (id: string) => element(id, HTMLInputElement)
export const button = (id: string) => element(id, HTMLButtonElement)
export const selectField = (id: string) => element(id, HTMLSelectElement)
export const byId = (id: string) => element(id, HTMLElement)
