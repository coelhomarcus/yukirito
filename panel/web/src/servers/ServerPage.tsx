import {ServerOff} from 'lucide-react'
import type {ReactNode} from 'react'
import {link, split} from '../address'
import {AgendaPage} from '../agenda/Agenda'
import type {Server} from '../api/types'
import {BackupsPage} from '../backups/Backups'
import {FilePage} from '../files/FilePage'
import {Files} from '../files/Files'
import {Log} from '../log/Log'
import {Safe} from '../shell/Safe'
import {SubNav} from '../shell/SubNav'
import {useServers} from '../state'
import {Empty, Failed, Heading, Loading} from '../ui'
import {ConsolePage} from './Console'
import {NetworkPage} from './Network'
import {OptionsPage} from './Options'
import {StartupPage} from './Startup'
import './servers.css'

interface Tab {
  path: string
  name: string
  show: (server: Server, rest: string) => ReactNode
}
const TABS: Tab[] = [
  {path: '', name: 'Console', show: server => <ConsolePage server={server}/>},
  {path: 'arquivos', name: 'Arquivos', show: (server, rest) => <Files server={server} path={rest}/>},
  {path: 'agenda', name: 'Agenda', show: (server, rest) => <AgendaPage server={server} path={rest}/>},
  {path: 'backups', name: 'Backups', show: server => <BackupsPage server={server}/>},
  {path: 'rede', name: 'Rede', show: server => <NetworkPage server={server}/>},
  {path: 'inicio', name: 'Inicialização', show: server => <StartupPage server={server}/>},
  {path: 'ajustes', name: 'Ajustes', show: server => <OptionsPage server={server}/>},
  {path: 'atividade', name: 'Atividade', show: server => <><Heading title="Atividade"/><Log server={server.id}/></>}
]
/** Um arquivo aberto, que é da aba Arquivos. */
const EDITOR = 'editar'

/** Um servidor aberto, com as abas dele. @param path o id, a aba e o que está aberto nela */
export function ServerPage({path}: {path: string}) {
  const {state, lost} = useServers(), [id, inside] = split(path), [head, rest] = split(inside), server = state?.servers.find(one => one.id === id)
  if (!server) return <main>{state ? <Empty icon={ServerOff}>Este servidor não existe mais.</Empty> : lost ? <Failed>Sem contato com o daemon.</Failed> : <Loading/>}</main>
  const editing = head === EDITOR && !!rest, now = TABS.find(tab => tab.path === (editing ? 'arquivos' : head)) || TABS[0]!
  const to = (tab: Tab) => link('servidor', id + (tab.path && '/' + tab.path))
  return <>
    <SubNav label={'Partes do servidor ' + server.name} tabs={TABS.map(tab => [to(tab), tab.name] as const)} now={to(now)}/>
    <main className="on-server"><Safe key={head} at={rest}>{editing ? <FilePage key={rest} server={server} path={rest}/> : now.show(server, rest)}</Safe></main>
  </>
}
