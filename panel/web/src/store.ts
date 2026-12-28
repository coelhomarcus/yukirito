import {useSyncExternalStore} from 'react'

/** Um valor que vive fora das páginas: quem o mostra é avisado, e ele continua ao trocar de página. */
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

/** Cada lugar que guarda algo digitado diz se ainda há o que salvar. */
const waiting: (() => boolean)[] = []
export const guard = (unsaved: () => boolean) => { waiting.push(unsaved) }
export const hasUnsaved = () => waiting.some(unsaved => unsaved())

/** O que foi mudado em várias coisas e ainda não foi salvo, pelo nome de cada uma. */
export function drafts<T>() {
  const all = store<Readonly<Record<string, T>>>({})
  guard(() => Object.keys(all.get()).length > 0)
  return {
    get: (key: string) => all.get()[key],
    use: all.use,
    /** Sem nada, esquece o que havia. */
    set(key: string, draft?: T) {
      const {[key]: _, ...others} = all.get()
      all.set(draft === undefined ? others : {...others, [key]: draft})
    }
  }
}
