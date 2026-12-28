import {useSyncExternalStore} from 'react'

/** A value that lives outside the pages: who shows it is told, and it stays when the page changes. */
export function store<T>(value: T) {
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(next: T) {
      value = next
      listeners.forEach(listener => listener())
    },
    use: () => useSyncExternalStore(listener => (listeners.add(listener), () => listeners.delete(listener)), () => value)
  }
}

/** Each place that keeps something typed says if there is still something to save. */
const waiting: (() => boolean)[] = []
export const guard = (unsaved: () => boolean) => { waiting.push(unsaved) }
export const hasUnsaved = () => waiting.some(unsaved => unsaved())

/** What was changed in several things and isn't saved yet, by the name of each one. */
export function drafts<T>() {
  const all = store<Readonly<Record<string, T>>>({})
  guard(() => Object.keys(all.get()).length > 0)
  return {
    get: (key: string) => all.get()[key],
    all: all.get,
    use: all.use,
    /** With nothing, forgets what there was. */
    set(key: string, draft?: T) {
      const {[key]: _, ...others} = all.get()
      all.set(draft === undefined ? others : {...others, [key]: draft})
    }
  }
}
