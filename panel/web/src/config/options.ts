import {api} from '../api/client'
import type {GameOptions, Server} from '../api/types'
import {put, refresh, useWatch} from '../api/watch'
import {isRunning} from '../state'
import {attempt} from '../ui'
import {useDraft} from './changes'

/** What changes right away, without a restart. */
const LIVE = ['gamemode', 'difficulty', 'white-list']

export const useOptions = (server: string) => useWatch('options', {server}, 15_000)

/** What is changed in server.properties, and how it is saved. */
export function useGameDraft(server: Server, values: GameOptions) {
  const {save, ...draft} = useDraft<GameOptions>(values), {touched, value} = draft
  return {...draft, save: () => save(async () => {
    const waits = touched.some(key => !LIVE.includes(String(key))) || server.state !== 'ON'
    const good = await attempt(async () => put(['options', {server: server.id}], await api('setoptions', {server: server.id, values: Object.fromEntries(touched.map(key => [key, value[key]!]))})), !isRunning(server) ? 'Salvo.' : waits ? 'Salvo. Vale quando o servidor reiniciar.' : 'Salvo, e já vale.')
    await refresh('state', 'players')
    return good
  })}
}
