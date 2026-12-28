import {useState} from 'react'
import {api} from '../api/client'
import type {Change} from '../api/types'
import {put, refresh, useWatch} from '../api/watch'
import {attempt} from '../ui'

/** The details of a server. */
export const useDetails = (server: string) => useWatch('details', {server}, 15_000)

/** Changes something in it. Answers if it worked. */
export async function change(server: string, what: Change, done: string) {
  const good = await attempt(async () => put(['details', {server}], await api('change', {server, ...what})), done)
  await refresh('state')
  return good
}

/** What was typed on top of the current values, and isn't saved yet. */
export function useDraft<T extends object>(now: T) {
  const [draft, setDraft] = useState<Partial<T>>({}), [busy, setBusy] = useState(false), touched = (Object.keys(draft) as (keyof T)[]).filter(key => JSON.stringify(draft[key]) !== JSON.stringify(now[key]))
  return {
    value: {...now, ...draft}, touched, busy, set: (part: Partial<T>) => setDraft({...draft, ...part}), drop: () => setDraft({}),
    save: async (send: () => Promise<boolean>) => {
      setBusy(true)
      if (await send()) setDraft({})
      setBusy(false)
    }
  }
}
/** When a change starts to count. */
export const said = (on: boolean) => on ? 'Salvo. Vale quando o servidor reiniciar.' : 'Salvo.'
