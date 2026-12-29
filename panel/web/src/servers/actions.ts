import {useState} from 'react'
import {api} from '../api/client'
import type {Calls, Server, State} from '../api/types'
import {queries, refresh} from '../api/watch'
import {ask, attempt} from '../ui'
import {askLeave} from './Leave'

/** While a request doesn't come back, its buttons don't respond. */
export function useBusy() {
  const [busy, setBusy] = useState(false)
  return [busy, async (action: () => Promise<unknown>, done = '') => {
    setBusy(true)
    const good = await attempt(action, done)
    await refresh('state')
    setBusy(false)
    return good
  }] as const
}

export type Verb = Calls['power'][0]['action']

/** Those that a proxy leads to, whose people fall with it. */
const behind = ({behind}: Server) => behind ? queries.getQueryData<State>(['state', {}])?.servers.filter(({id}) => behind.includes(id)) : undefined

/** Turns on, turns off or restarts. Killing asks first, since what wasn't saved is lost, and so do the others with somebody playing, who can be told in the chat. */
export async function act(server: Server, action: Verb) {
  const {id, name} = server
  if (action === 'kill' && !await ask(`Encerrar ${name} à força?`, 'O que o mundo ainda não salvou se perde.', 'Encerrar à força')) return
  const after = (action === 'stop' || action === 'restart') && server.state === 'ON' && !server.leaving ? await askLeave(action, [server], behind(server)) : 0
  if (after === undefined) return
  await attempt(() => api('power', {server: id, action, ...after && {after}}))
  await refresh('state')
}

/** What is done with several at once. */
export type Together = Exclude<Verb, 'kill' | 'cancel'>

/** The same with several, one after the other. One that refuses doesn't stop the next ones. @param after for how many seconds it is told in the chat, 0 for now */
export async function actAll(servers: Server[], action: Together, after = 0) {
  for (const {id, name, state} of servers) await attempt(() => api('power', {server: id, action, ...after && state === 'ON' && {after}}).catch((e: Error) => { throw new Error(name + ': ' + e.message) }))
  await refresh('state')
}
