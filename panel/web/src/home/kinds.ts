import {GITHUB, MODPACKS} from '../address'

/** What someone wants to do with a server, before knowing the name of any program. `programs` go from the most recommended to the least. */
export interface Kind { id: string, name: string, about: string, programs: readonly string[], /** How much RAM is enough to start, in MB. */ memory: number, /** The page where it goes on, for one that is chosen from a catalogue. */ to?: string }

/** The choices, by the question that each one answers: one that begins empty, or one that somebody already made. */
export const GROUPS: readonly [title: string, kinds: readonly Kind[]][] = [
  ['Novo, do zero', [
    {id: 'plugins', name: 'Com plugins', about: 'Lojas, terrenos e comandos. Todos entram com o Minecraft normal.', programs: ['paper', 'purpur'], memory: 2048},
    {id: 'mods', name: 'Com mods', about: 'Itens e máquinas novas. Cada jogador instala os mesmos mods.', programs: ['fabric', 'neoforge', 'forge'], memory: 4096},
    {id: 'pure', name: 'Minecraft puro', about: 'O jogo como a Mojang fez, sem nada a mais.', programs: ['vanilla'], memory: 2048}
  ]],
  ['Já pronto', [
    {id: 'pack', name: 'Um modpack', about: 'Mods já escolhidos para funcionar juntos, do catálogo ou de um arquivo seu.', programs: [], memory: 4096, to: MODPACKS},
    {id: 'bring', name: 'Importar .zip', about: 'Um servidor que você já tem em outro lugar, com o mundo e as configurações.', programs: [], memory: 4096},
    {id: 'github', name: 'Do GitHub', about: 'Os servidores de um repositório, que recebem as versões novas dele.', programs: [], memory: 2048, to: GITHUB}
  ]],
  ['Avançado', [
    {id: 'network', name: 'Rede de servidores', about: 'Um endereço só, que leva os jogadores aos seus outros servidores.', programs: ['velocity'], memory: 512},
    {id: 'own', name: 'Jar próprio', about: 'Você envia o programa do servidor.', programs: ['custom'], memory: 2048}
  ]]
]
export const KINDS = GROUPS.flatMap(([, kinds]) => kinds)
export const kindBy = (id: string) => KINDS.find(kind => kind.id === id)

/** The amounts of RAM to choose from, in MB: those of the kind that fit in the machine. The smallest one is always there. */
export function amounts({id, memory}: Kind, most = Infinity) {
  const all = id === 'pack' ? [2048, 4096, 6144] : memory < 1024 ? [512, 1024, 2048] : [1024, 2048, 4096]
  return all.filter((mb, i) => !i || mb <= most)
}
/** The one already chosen: what is enough for the kind, or the biggest that fits. */
export const suggested = (kind: Kind, most?: number) => amounts(kind, most).findLast(mb => mb <= kind.memory)!
