// As partes de um servidor, com o ícone de cada uma. `also` são outras palavras com que se procura.
import {Archive, Blocks, CalendarClock, EthernetPort, FolderOpen, Gamepad2, History, Rocket, Settings, SquareTerminal, Users, type LucideIcon} from 'lucide-react'
import type {Server} from '../api/types'

const TABS = [
  {path: '', name: 'Console', icon: SquareTerminal, also: 'comando log'},
  {path: 'jogadores', name: 'Jogadores', icon: Users, also: 'online op whitelist banir expulsar'},
  {path: 'minecraft', name: 'Minecraft', icon: Gamepad2, also: 'opções dificuldade modo motd whitelist máximo server.properties'},
  {path: 'plugins', name: 'Plugins', icon: Blocks, also: 'instalar modrinth adicionar'},
  {path: 'arquivos', name: 'Arquivos', icon: FolderOpen, also: 'pasta configuração plugins mods'},
  {path: 'agenda', name: 'Agenda', icon: CalendarClock, also: 'reinício horário'},
  {path: 'backups', name: 'Backups', icon: Archive, also: 'cópia restaurar'},
  {path: 'rede', name: 'Rede', icon: EthernetPort, also: 'endereço porta'},
  {path: 'inicio', name: 'Inicialização', icon: Rocket, also: 'memória ram java variáveis'},
  {path: 'ajustes', name: 'Ajustes', icon: Settings, also: 'nome reinstalar apagar'},
  {path: 'atividade', name: 'Atividade', icon: History, also: 'registro quem mudou'}
] as const satisfies readonly {path: string, name: string, icon: LucideIcon, also: string}[]
export type TabPath = typeof TABS[number]['path']

/** Como se chama o que se adiciona ao programa dele. Falta no Vanilla, que não aceita nada, e num jar próprio, de que não se sabe. */
export const addonsOf = ({software}: Pick<Server, 'software'>) => ['paper', 'purpur', 'velocity'].includes(software) ? 'Plugins' : ['fabric', 'forge', 'neoforge'].includes(software) ? 'Mods' : undefined

/** Só as que servem para ele. */
export function tabsOf(server: Pick<Server, 'software' | 'proxy'>) {
  const addons = addonsOf(server)
  return TABS.filter(({path}) => path === 'plugins' ? addons : path === 'jogadores' || path === 'minecraft' ? !server.proxy : true).map(tab => ({...tab, name: tab.path === 'plugins' ? addons! : tab.name}))
}
