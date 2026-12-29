import type {Server} from '../api/types'
import {isAlive, isRunning, status, type Mood} from '../state'

/** A proxy with the servers that are behind it. */
export interface Network {
  /** The repository it came from, or else its proxy. */
  id: string
  name: string
  proxy: Server
  /** The proxy first. */
  servers: Server[]
  /** The repository it came from. */
  project?: string
}

/** The networks there are: a proxy with what came with it from the same repository, and with the servers its own file leads to. A server is only in one of them, and a proxy with nobody behind isn't one. */
export function networksOf(servers: Server[]): Network[] {
  const taken = new Set<string>(), networks: Network[] = []
  for (const proxy of servers) {
    if (!proxy.proxy || taken.has(proxy.id)) continue
    const {origin} = proxy, mine = servers.filter(one => !taken.has(one.id) && one !== proxy && (origin && one.origin?.project === origin.project || !one.proxy && proxy.behind?.includes(one.id)))
    if (!mine.length) continue
    const all = [proxy, ...mine]
    all.forEach(({id}) => taken.add(id))
    networks.push({id: origin?.project || proxy.id, name: origin?.name || proxy.name, proxy, servers: all, project: origin?.project})
  }
  return networks
}

/** How a network is, in words. The one that isn't well comes first, by its name. */
export function told(servers: Server[]): [Mood, string] {
  const each = servers.map(server => [server, ...status(server)] as const), on = `${servers.filter(({state}) => state === 'ON').length} de ${servers.length} ligados`
  if (servers.every(({state}) => state === 'LOST')) return ['fail', 'Sem resposta']
  for (const mood of ['fail', 'busy'] as const) {
    const some = each.filter(one => one[1] === mood), words = new Set(some.map(([, , said]) => said[0]!.toLowerCase() + said.slice(1))), [word] = words
    if (some.length === 1) return [mood, `${some[0]![0].name}: ${word}`]
    if (some.length) return [mood, mood === 'fail' ? some.length + ' com problema' : words.size === 1 ? `${some.length} ${word}` : on]
  }
  return servers.some(isRunning) ? ['on', on] : ['off', 'Todos desligados']
}

/** The RAM of all those that are on. */
export const memoryOf = (servers: Server[]) => servers.filter(isAlive).reduce((sum, {memory, limit}) => ({used: sum.used + memory, limit: sum.limit + limit}), {used: 0, limit: 0})
