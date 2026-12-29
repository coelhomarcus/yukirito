// The parts of a server, with the icon of each one. `also` are other words it is searched by.
import {Archive, Blocks, CalendarClock, EthernetPort, FolderOpen, Gamepad2, History, MemoryStick, MessageSquareText, Package, Palette, Puzzle, Settings, SlidersHorizontal, SquareTerminal, Users, type LucideIcon} from 'lucide-react'
import {plain} from '../shell/found'
import {age} from './commands'
import type {Server} from '../api/types'

const TABS = [
  {path: '', name: 'Console', icon: SquareTerminal, also: 'comando log'},
  {path: 'jogadores', name: 'Jogadores', icon: Users, also: 'online op whitelist banir expulsar'},
  {path: 'plugins', name: 'Plugins', icon: Blocks, also: 'instalar modrinth adicionar'},
  {path: 'datapacks', name: 'Datapacks', icon: Puzzle, also: 'instalar modrinth adicionar mundo'},
  {path: 'arquivos', name: 'Arquivos', icon: FolderOpen, also: 'pasta configuração plugins mods'},
  {path: 'backups', name: 'Backups', icon: Archive, also: 'cópia restaurar'},
  {path: 'agenda', name: 'Agenda', icon: CalendarClock, also: 'reinício horário'},
  {path: 'configuracoes', name: 'Configurações', icon: Settings, also: 'ajustes opções nome apagar'}
] as const satisfies readonly {path: string, name: string, icon: LucideIcon, also: string}[]
export type TabPath = typeof TABS[number]['path']

/** What the things added to its program are called. Missing in Vanilla, which accepts none, and in a jar of one's own, which nothing is known about. */
export const addonsOf = ({software}: Pick<Server, 'software'>) => ['paper', 'purpur', 'velocity'].includes(software) ? 'Plugins' : ['fabric', 'forge', 'neoforge'].includes(software) ? 'Mods' : undefined

/** The datapacks are of the game itself, since the 1.13. The version of a jar of one's own isn't known. */
export const hasDatapacks = ({proxy, version}: Pick<Server, 'proxy' | 'version'>) => !proxy && !!version && age(version) >= 13

/** Only those that make sense for it. */
export function tabsOf(server: Pick<Server, 'software' | 'proxy' | 'version'>) {
  const addons = addonsOf(server)
  return TABS.filter(({path}) => path === 'plugins' ? addons : path === 'datapacks' ? hasDatapacks(server) : path === 'jogadores' ? !server.proxy : true).map(tab => ({...tab, name: tab.path === 'plugins' ? addons! : tab.name}))
}

/** The parts of Configurações. `has` are the names of what is in each one, which its search shows when it finds them. `game` is only for who has a world. */
const PARTS = [
  {path: '', name: 'Geral', icon: SlidersHorizontal, about: 'Nome, exportar e apagar', has: ['Nome', 'Id', 'Data de criação', 'Quedas em 24 horas', 'Duplicar o servidor', 'Exportar o servidor', 'Apagar o servidor'], also: 'baixar levar migrar mudar máquina zip banco dados importar copiar clonar testar renomear excluir deletar eula'},
  {path: 'jogo', name: 'Jogo', icon: Gamepad2, about: 'Dificuldade, whitelist, limites', game: true, also: 'minecraft server.properties dimensão spawn pirata mundo',
    has: ['Dificuldade', 'Modo de jogo', 'Máximo de jogadores', 'Whitelist', 'Só contas originais', 'PvP', 'Voar', 'Nether', 'Monstros', 'Blocos de comando', 'Distância em chunks', 'Proteção de onde se nasce']},
  {path: 'mensagem', name: 'Mensagem e ícone', icon: MessageSquareText, about: 'Como aparece no Minecraft', game: true, has: ['Mensagem (MOTD)', 'Ícone', 'Cores'], also: 'server-icon imagem foto lista'},
  {path: 'texturas', name: 'Pacote de texturas', icon: Palette, about: 'O que o jogador baixa ao entrar', game: true, has: ['Link do pacote de texturas', 'Obrigatório', 'Aviso ao entrar'], also: 'resource pack textura sha1 som'},
  {path: 'memoria', name: 'Memória RAM', icon: MemoryStick, about: 'Quanto ele pode usar', has: ['Memória RAM'], also: 'gb limite lag'},
  {path: 'programa', name: 'Programa', icon: Package, about: 'Versão, Java e reinstalar', has: ['Trocar a versão', 'Versão do Java', 'Reinstalar', 'Opções do Java', 'Quando ele desliga sozinho', 'Variáveis de ambiente', 'Comando que liga o servidor'], also: 'compilação atualizar flags inicialização religar minigame partida'},
  {path: 'endereco', name: 'Endereço', icon: EthernetPort, about: 'Portas e quem conecta', has: ['Endereço', 'Porta', 'Quem conecta nele', 'Portas extras'], also: 'ip rede dns domínio proxy udp tcp bedrock geyser voz voice chat mapa'},
  {path: 'atividade', name: 'Atividade', icon: History, about: 'O que foi feito no painel', has: ['Atividade'], also: 'registro quem mudou histórico log'}
] as const satisfies readonly {path: string, name: string, icon: LucideIcon, about: string, has: readonly string[], also: string, game?: true}[]
export type PartPath = typeof PARTS[number]['path']

export const partsOf = ({proxy}: Pick<Server, 'proxy'>) => PARTS.filter(part => !proxy || !('game' in part))
export type Part = typeof PARTS[number]

/** The parts with what is searched, each with a line about it: what was found in it, or what it is. */
export function findParts(parts: readonly Part[], search: string) {
  //from the start of each word, or "porta" would find what exports
  const cut = (text: string) => plain(text).split(/[^a-z0-9]+/).filter(Boolean), words = cut(search), all = (text: string) => { const own = cut(text); return words.every(word => own.some(one => one.startsWith(word))) }
  if (!words.length) return parts.map(part => ({part, line: part.about as string}))
  return parts.filter(({name, about, has, also}) => all([name, about, ...has, also].join(' '))).map(part => ({part, line: part.has.filter(all).join(', ') || part.about}))
}
