import type {SkinOf} from '../web/src/api/types'
import {turns} from './turns'

const DAY = 24 * 60 * 60_000, AGAIN = 60_000, MOST = 5000

/** The skin of the Minecraft account with a name. Asks Mojang, so it works with the servers off. */
export class Skins {
  readonly #known = new Map<string, {skin: SkinOf, until: number}>()
  readonly #asking = new Map<string, Promise<SkinOf>>()
  /** A long whitelist asks for many at once, and Mojang refuses who asks too much. */
  readonly #few = turns(4)

  /** Looks for a new skin once a day. If Mojang doesn't answer, the last one stays. */
  async of(name: string): Promise<SkinOf> {
    if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) return {kind: 'NOBODY'}
    const key = name.toLowerCase(), last = this.#known.get(key)
    if (last && Date.now() < last.until) return last.skin
    let asking = this.#asking.get(key)
    if (!asking) this.#asking.set(key, asking = this.#few(() => this.#look(name, key, last?.skin)).finally(() => this.#asking.delete(key)))
    return asking
  }

  async #look(name: string, key: string, last?: SkinOf) {
    let skin: SkinOf, until = Date.now() + DAY
    try {
      skin = await ask(name)
    } catch {
      skin = last ?? {kind: 'SILENT'}
      until = Date.now() + AGAIN
    }
    if (this.#known.size >= MOST) this.#known.clear()
    this.#known.set(key, {skin, until})
    return skin
  }
}

async function ask(name: string): Promise<SkinOf> {
  const account = await get('https://api.mojang.com/users/profiles/minecraft/' + name)
  if (!account) return {kind: 'NOBODY'}
  if (!/^[0-9a-f]{32}$/.test(account.id)) throw Error('a Mojang respondeu outra coisa')
  const profile = await get('https://sessionserver.mojang.com/session/minecraft/profile/' + account.id)
  return profile ? read(profile) : {kind: 'NOBODY'}
}

/** From what Mojang says of an account. The code goes in an address on the page, so nothing else gets through. */
export function read(profile: {properties: {name: string, value: string}[]}): SkinOf {
  const property = profile.properties.find(one => one.name === 'textures')
  const skin = property && JSON.parse(Buffer.from(property.value, 'base64').toString()).textures.SKIN
  const code = skin && /\/([0-9a-f]{10,64})$/.exec(skin.url)?.[1]
  return code ? {kind: 'OWN', code, ...skin.metadata?.model && {slim: true}} : {kind: 'STANDARD'}
}

async function get(url: string) {
  const response = await fetch(url, {signal: AbortSignal.timeout(6000)})
  if (response.status === 404 || response.status === 204) return undefined
  if (response.status !== 200) throw Error('a Mojang respondeu ' + response.status)
  return response.json() as Promise<any>
}
