// What can be looked for in the catalogue, and how it is written in the address, so that going back or reloading keeps it.
import {Blocks, Boxes, Carrot, Coins, Compass, Cpu, Ghost, Globe, Feather, Flame, Lamp, Library, MessagesSquare, PawPrint, ScrollText, ServerCog, SlidersHorizontal, Sword, Swords, TrainFront, Trophy, Users, WandSparkles, Wrench, Zap, type LucideIcon} from 'lucide-react'
import type {Asked, PackRelease, SearchOrder} from '../api/types'

export type Categories = Record<string, {name: string, icon: LucideIcon}>
/** The categories of plugins and mods, by the name the catalogue gives them. One that isn't here isn't shown. */
export const CATEGORIES: Categories = {
  management: {name: 'Administração', icon: ServerCog}, storage: {name: 'Armazenamento', icon: Boxes}, adventure: {name: 'Aventura', icon: Compass}, library: {name: 'Bibliotecas', icon: Library}, cursed: {name: 'Bizarros', icon: Ghost},
  food: {name: 'Comida', icon: Carrot}, mobs: {name: 'Criaturas', icon: PawPrint}, decoration: {name: 'Decoração', icon: Lamp}, optimization: {name: 'Desempenho', icon: Zap}, economy: {name: 'Economia', icon: Coins},
  equipment: {name: 'Equipamentos', icon: Sword}, worldgen: {name: 'Geração do mundo', icon: Globe}, magic: {name: 'Magia', icon: WandSparkles}, 'game-mechanics': {name: 'Mecânicas do jogo', icon: SlidersHorizontal}, minigame: {name: 'Minigames', icon: Trophy},
  social: {name: 'Social', icon: MessagesSquare}, technology: {name: 'Tecnologia', icon: Cpu}, transportation: {name: 'Transporte', icon: TrainFront}, utility: {name: 'Utilidades', icon: Wrench}
}

/** Those of modpacks. */
export const PACKS: Categories = {
  adventure: {name: 'Aventura', icon: Compass}, combat: {name: 'Combate', icon: Swords}, 'kitchen-sink': {name: 'De tudo um pouco', icon: Blocks}, optimization: {name: 'Desempenho', icon: Zap}, challenging: {name: 'Difíceis', icon: Flame},
  lightweight: {name: 'Leves', icon: Feather}, magic: {name: 'Magia', icon: WandSparkles}, quests: {name: 'Missões', icon: ScrollText}, multiplayer: {name: 'Para jogar junto', icon: Users}, technology: {name: 'Tecnologia', icon: Cpu}
}
/** The programs of a modpack, from the most common to the least. */
export const PROGRAMS: Record<string, string> = {fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge'}

export const ORDERS: readonly (readonly [SearchOrder, string])[] = [['relevance', 'Mais parecidos'], ['downloads', 'Mais baixados'], ['follows', 'Mais seguidos'], ['updated', 'Atualizados há pouco'], ['newest', 'Mais novos']]
export const COUNTS = ['10', '20', '50', '100'] as const

export interface Filters {
  text: string
  /** Nothing for the usual one: the most alike with a text, and the most downloaded without one. */
  order?: SearchOrder
  count: number
  page: number
  with: string[]
  without: string[]
  /** Only what who plays doesn't have to install. */
  alone: boolean
  open: boolean
  /** Without those already installed. */
  fresh: boolean
  /** Only of modpacks: the id of a program and a version of Minecraft, empty for any. */
  program: string
  minecraft: string
}
/** What to change to have no filter, only the text and the order. */
export const NONE = {with: [], without: [], alone: false, open: false, fresh: false, program: '', minecraft: ''} satisfies Partial<Filters>
export const orderOf = ({order, text}: Filters): SearchOrder => order || (text ? 'relevance' : 'downloads')

export function readFilters(address: URLSearchParams, categories = CATEGORIES): Filters {
  const list = (key: string) => [...new Set((address.get(key) || '').split(','))].filter(name => Object.hasOwn(categories, name)), page = Number(address.get('pagina')), leave = list('sem'), program = address.get('programa') || '', minecraft = address.get('minecraft') || ''
  return {
    text: (address.get('busca') || '').slice(0, 200), order: ORDERS.find(([order]) => order === address.get('ordem'))?.[0], count: Number(COUNTS.find(one => one === address.get('por')) || 20), page: Number.isInteger(page) && page > 0 ? page : 1,
    with: list('com').filter(name => !leave.includes(name)), without: leave, alone: address.has('sozinho'), open: address.has('aberto'), fresh: address.has('novos'),
    program: Object.hasOwn(PROGRAMS, program) ? program : '', minecraft: /^\d+(\.\d+)+$/.test(minecraft) ? minecraft : ''
  }
}

/** Only what isn't the usual goes to the address. */
export function writeFilters({text, order, count, page, with: those, without, alone, open, fresh, program, minecraft}: Filters) {
  const all: [string, string | false | undefined][] = [['busca', text], ['ordem', order], ['programa', program], ['minecraft', minecraft], ['com', those.join(',')], ['sem', without.join(',')], ['sozinho', alone && '1'], ['aberto', open && '1'], ['novos', fresh && '1'], ['por', count !== 20 && String(count)], ['pagina', page > 1 && String(page)]]
  return new URLSearchParams(all.filter((one): one is [string, string] => !!one[1]))
}

export const howMany = (filters: Filters) => filters.with.length + filters.without.length + Number(filters.alone) + Number(filters.open) + Number(filters.fresh) + Number(!!filters.program) + Number(!!filters.minecraft)
export const without = (list: string[], name: string) => list.filter(one => one !== name)

/** What is asked for. @param mine the projects already installed */
export const asked = (filters: Filters, mine: string[] = []): Asked => ({
  text: filters.text, from: (filters.page - 1) * filters.count, count: filters.count, order: orderOf(filters), with: filters.with, without: filters.without, alone: filters.alone, open: filters.open, hidden: filters.fresh ? mine.slice(0, 100) : []
})

/** The version of a modpack to begin with: the newest finished one of what was being filtered, or the usual one. */
export function usual({releases, choice}: {releases: PackRelease[], choice?: string}, {program, minecraft} = {program: '', minecraft: ''}) {
  const those = releases.filter(one => (!program || one.software === program) && (!minecraft || one.minecraft === minecraft)), normal = releases.find(one => one.id === choice)
  return normal && those.includes(normal) ? normal : those.find(one => one.type === 'release') || those[0] || normal
}

/** The pages to choose from: the first, the last and those around the open one. 0 is where some are missing. */
export function pages(now: number, last: number) {
  const shown = [...new Set([1, now - 1, now, now + 1, last])].filter(page => page >= 1 && page <= last).sort((a, b) => a - b)
  return shown.flatMap((page, i) => { const before = shown[i - 1]; return before === undefined || page - before === 1 ? [page] : page - before === 2 ? [page - 1, page] : [0, page] })
}
