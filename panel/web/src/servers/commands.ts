// What can be typed on the console, to complete it. It only suggests: the server is who knows if a command exists.
import type {Players, Server} from '../api/types'

/**
 * A command a line. `a|b` are the words of a place, `<on>` is who is playing, `<known>` who already joined, `<op>`, `<white>` and `<ban>` those of each list, and `*` anything else.
 */
const GAME = `
advancement grant|revoke <on> only|everything|from|through|until
attribute <on> *
ban <known> *
ban-ip <on> *
banlist players|ips
bossbar add|get|list|remove|set
clear <on>
clone * * * * * * * * * replace|masked|filtered
damage <on> *
data get|merge|modify|remove block|entity|storage
datapack list available|enabled
datapack enable|disable *
debug start|stop
defaultgamemode survival|creative|adventure|spectator
deop <op>
difficulty peaceful|easy|normal|hard
effect give|clear <on> *
enchant <on> *
execute as|at|if|unless|in|positioned|run
experience add|set|query <on> * points|levels
fill * * * * * * * replace|keep|outline|hollow|destroy
forceload add|remove|query
function *
gamemode survival|creative|adventure|spectator <on>
gamerule doDaylightCycle|doMobSpawning|doWeatherCycle|keepInventory|mobGriefing|doFireTick|doImmediateRespawn|playersSleepingPercentage|randomTickSpeed|showDeathMessages|announceAdvancements|naturalRegeneration|spawnRadius true|false
give <on> *
help
item modify|replace block|entity
kick <on> *
kill <on>
list uuids
locate structure|biome|poi *
loot give|insert|spawn|replace
me *
msg <on> *
op <known>
pardon <ban>
pardon-ip *
particle *
place feature|jigsaw|structure|template
playsound *
recipe give|take <on> *
reload
ride <on> mount|dismount
rotate <on> *
save-all flush
save-off
save-on
say *
schedule function|clear
scoreboard objectives add|list|modify|remove|setdisplay
scoreboard players add|enable|get|list|operation|remove|reset|set
seed
setblock *
setidletimeout *
setworldspawn *
spawnpoint <on> *
spectate <on> <on>
spreadplayers *
stop
stopsound <on>
summon *
tag <on> add|list|remove
team add|empty|join|leave|list|modify|remove
teleport <on> <on>
tell <on> *
tellraw <on> *
tick freeze|query|rate|sprint|step|unfreeze
time set day|noon|night|midnight
time add|query *
title <on> title|subtitle|actionbar|clear|reset|times
tp <on> <on>
transfer *
trigger *
weather clear|rain|thunder
whitelist on|off|list|reload
whitelist add <known>
whitelist remove <white>
worldborder add|center|damage|get|set|warning
xp add|set|query <on> * points|levels`
/** The version, in the 1.x, that brought each of the newer ones. */
const SINCE: Record<string, number> = {advancement: 12, attribute: 16, bossbar: 13, damage: 19, data: 13, datapack: 13, forceload: 13, function: 12, item: 17, locate: 11, loot: 14, place: 19, recipe: 12, ride: 19, rotate: 21, schedule: 14, spectate: 15, tag: 13, team: 13, teleport: 10, tick: 20, transfer: 20}
const PAPER = `
bukkit:help
paper reload|version|entity|heap
plugins
restart
spigot reload
tps
version *`
const PURPUR = `
purpur reload|version`
const FORGE = `
forge tps|mods|entity|track|generate`
const NEOFORGE = `
neoforge tps|mods|entity|track|generate`
const VELOCITY = `
glist all
send <on> *
server *
shutdown
velocity plugins|reload|version|info|dump|heap`

const read = (text: string) => text.trim().split('\n').map(line => line.split(' '))
const OF: Record<string, string[][]> = {paper: read(PAPER), purpur: [...read(PAPER), ...read(PURPUR)], forge: read(FORGE), neoforge: read(NEOFORGE)}, BASE = read(GAME), PROXY = read(VELOCITY)

/** 8 for the 1.8, 26 for the 26.1. Without a version, as the newest. */
export const age = (version: string) => { const [first = '', second = ''] = version.split('.'); return !first ? Infinity : first === '1' ? Number(second) || Infinity : Number(first) || Infinity }

/** All that a server is known to have. @param own the ones of its plugins */
export function commandsOf({software, version, proxy}: Pick<Server, 'software' | 'version' | 'proxy'>, own: string[] = []) {
  if (proxy) return PROXY
  const now = age(version), all = [...BASE.filter(([name]) => now >= (SINCE[name!] || 0)), ...OF[software] || []], known = new Set(all.map(([name]) => name))
  return [...all, ...own.filter(name => !known.has(name)).map(name => [name])].sort((a, b) => a[0]! < b[0]! ? -1 : a[0]! > b[0]! ? 1 : 0)
}

/** If what comes now is the name of somebody, for who is playing to be asked for. */
export const wantsNames = (commands: string[][], text: string) => { const words = text.replace(/^\//, '').split(' '); return at(commands, words).some(place => place.startsWith('<')) }

const fits = (place: string, word: string) => place === '*' || place.startsWith('<') || place.split('|').includes(word)
/** The places that come where the last word is. */
const at = (commands: string[][], words: string[]) => words.length < 2 ? [] : commands.filter(([name, ...places]) => name === words[0]!.toLowerCase() && words.length - 1 <= places.length && words.slice(1, -1).every((word, i) => fits(places[i]!, word))).map(one => one[words.length - 1]!)

/** What the last word can become. Empty when there is nothing to suggest, or it is already whole. */
export function suggest(commands: string[][], text: string, players?: Partial<Pick<Players, 'online' | 'operators' | 'allowed' | 'banned' | 'seen'>>) {
  const words = text.replace(/^\//, '').split(' '), last = words.at(-1)!.toLowerCase()
  if (words.length === 1 && !last) return []
  const names: Record<string, string[] | undefined> = {'<on>': [...players?.online || [], '@a'], '<known>': [...players?.online || [], ...players?.seen || []], '<op>': players?.operators, '<white>': players?.allowed, '<ban>': players?.banned?.map(one => one.name)}
  const all = words.length === 1 ? commands.map(one => one[0]!) : at(commands, words).flatMap(place => place === '*' ? [] : place.startsWith('<') ? names[place] || [] : place.split('|'))
  const found = [...new Set(all)].filter(one => one.toLowerCase().startsWith(last))
  return found.length === 1 && found[0]!.toLowerCase() === last ? [] : found
}

/** The text with its last word changed. */
export const complete = (text: string, word: string) => text.slice(0, text.lastIndexOf(' ') + 1 || (text.startsWith('/') ? 1 : 0)) + word
