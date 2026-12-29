// How many people are playing, as the servers say.
import type {Server} from '../api/types'

/** Of all of them together, without the proxies, whose people are in the others. `unknown` if one that is on didn't answer. */
export function playersOf(servers: Server[]) {
  const on = servers.filter(({proxy, state}) => !proxy && state === 'ON')
  return {count: on.reduce((sum, {players = 0}) => sum + players, 0), unknown: on.some(({players}) => players === undefined)}
}

/** In words, or nothing if it isn't known. */
export function playing({state, players, most}: Pick<Server, 'state' | 'players' | 'most'>) {
  if (state !== 'ON' || players === undefined) return
  return players ? `${players}${most ? ` de ${most}` : ''} jogando` : 'Ninguém jogando'
}

/** Why it crashed, without the advice that comes after it, to go on a phrase. */
export const briefly = (why: string) => why.split(':')[0]!.replace(/\.$/, '').replace(/^./, first => first.toLowerCase())
