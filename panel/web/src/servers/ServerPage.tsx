import {ServerOff} from 'lucide-react'
import type {ReactNode} from 'react'
import {link, split} from '../address'
import {AddonsPage} from '../addons/Addons'
import {AgendaPage} from '../agenda/Agenda'
import type {Server} from '../api/types'
import {BackupsPage} from '../backups/Backups'
import {FilePage} from '../files/FilePage'
import {Files} from '../files/Files'
import {Log} from '../log/Log'
import {PlayersPage} from '../players/Players'
import {Safe} from '../shell/Safe'
import {SubNav} from '../shell/SubNav'
import {useServers} from '../state'
import {Empty, Failed, Heading, Loading} from '../ui'
import {ConsolePage} from './Console'
import {GamePage} from './Game'
import {NetworkPage} from './Network'
import {OptionsPage} from './Options'
import {StartupPage} from './Startup'
import {tabsOf, type TabPath} from './tabs'
import './servers.css'

const PAGES: Record<TabPath, (server: Server, rest: string) => ReactNode> = {
  '': server => <ConsolePage server={server}/>,
  jogadores: server => <PlayersPage server={server}/>,
  minecraft: server => <GamePage server={server}/>,
  plugins: (server, rest) => <AddonsPage server={server} path={rest}/>,
  arquivos: (server, rest) => <Files server={server} path={rest}/>,
  agenda: (server, rest) => <AgendaPage server={server} path={rest}/>,
  backups: server => <BackupsPage server={server}/>,
  rede: server => <NetworkPage server={server}/>,
  inicio: server => <StartupPage server={server}/>,
  ajustes: server => <OptionsPage server={server}/>,
  atividade: server => <><Heading title="Atividade"/><Log server={server.id}/></>
}
/** An open file, which belongs to the Arquivos tab. */
const EDITOR = 'editar'

/** An open server, with its tabs. @param path the id, the tab and what is open in it */
export function ServerPage({path}: {path: string}) {
  const {state, lost} = useServers(), [id, inside] = split(path), [head, rest] = split(inside), server = state?.servers.find(one => one.id === id)
  if (!server) return <main>{state ? <Empty icon={ServerOff}>Este servidor não existe mais.</Empty> : lost ? <Failed>Sem contato com o daemon.</Failed> : <Loading/>}</main>
  const editing = head === EDITOR && !!rest, tabs = tabsOf(server), now = tabs.find(tab => tab.path === (editing ? 'arquivos' : head)) || tabs[0]!
  const to = ({path}: {path: TabPath}) => link('servidor', id + (path && '/' + path))
  return <>
    <SubNav label={'Partes do servidor ' + server.name} tabs={tabs.map(tab => [to(tab), tab.name, tab.icon] as const)} now={to(now)}/>
    <main className="on-server"><Safe key={head} at={rest}>{editing ? <FilePage key={rest} server={server} path={rest}/> : PAGES[now.path](server, rest)}</Safe></main>
  </>
}
