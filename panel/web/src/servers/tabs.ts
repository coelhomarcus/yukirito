// As partes de um servidor, com o ícone de cada uma. `also` são outras palavras com que se procura.
import {Archive, CalendarClock, EthernetPort, FolderOpen, History, Rocket, Settings, SquareTerminal, type LucideIcon} from 'lucide-react'

const TABS = [
  {path: '', name: 'Console', icon: SquareTerminal, also: 'comando log'},
  {path: 'arquivos', name: 'Arquivos', icon: FolderOpen, also: 'pasta configuração plugins mods'},
  {path: 'agenda', name: 'Agenda', icon: CalendarClock, also: 'reinício horário'},
  {path: 'backups', name: 'Backups', icon: Archive, also: 'cópia restaurar'},
  {path: 'rede', name: 'Rede', icon: EthernetPort, also: 'endereço porta'},
  {path: 'inicio', name: 'Inicialização', icon: Rocket, also: 'memória ram java variáveis'},
  {path: 'ajustes', name: 'Ajustes', icon: Settings, also: 'nome reinstalar apagar'},
  {path: 'atividade', name: 'Atividade', icon: History, also: 'registro quem mudou'}
] as const satisfies readonly {path: string, name: string, icon: LucideIcon, also: string}[]
export type TabPath = typeof TABS[number]['path']

/** Só as que servem para ele. */
export const tabsOf = (_: unknown) => TABS
