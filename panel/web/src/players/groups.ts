// Who is in each part of the page of players. The game treats Notch and notch as the same person.
import type {Ban, Players} from '../api/types'

export type GroupPath = '' | 'op' | 'whitelist' | 'banidos'
export interface Person { name: string, online: boolean, op: boolean, listed: boolean, ban?: Ban }

const same = (name: string) => name.toLowerCase()

/** Everyone the server knows, once each: who is online, who already joined, from the most recent, and who is only in a list. */
export function everyone({online = [], operators, allowed, banned, seen}: Players, gone: (name: string) => boolean = () => false) {
  const here = new Set(online.filter(name => !gone(name)).map(same)), ops = new Set(operators.map(same)), listed = new Set(allowed.map(same)), bans = new Map(banned.map(one => [same(one.name), one])), joined = new Set([...online, ...seen].map(same))
  const names = new Map<string, string>()
  for (const name of [...online, ...seen, ...allowed, ...operators, ...banned.map(one => one.name)]) if (!names.has(same(name))) names.set(same(name), name)
  const all = [...names].map(([key, name]): Person & {joined: boolean} => ({name, online: here.has(key), op: ops.has(key), listed: listed.has(key), ban: bans.get(key), joined: joined.has(key)}))
  return {all, online: all.filter(one => one.online), before: all.filter(one => !one.online && one.joined), never: all.filter(one => !one.joined)}
}

export const inGroup: Record<GroupPath, (one: Person) => boolean> = {'': () => true, op: one => one.op, whitelist: one => one.listed, banidos: one => !!one.ban}
