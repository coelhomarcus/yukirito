import {ServerOff} from 'lucide-react'
import {Navigate, Route, Routes, useLocation, useParams} from 'react-router'
import {Installed, Search} from '../addons/Addons'
import {serverPath} from '../address'
import {AgendaPage, OpenedPage} from '../agenda/Agenda'
import type {Server} from '../api/types'
import {BackupsPage} from '../backups/Backups'
import {FilePage} from '../files/FilePage'
import {Files} from '../files/Files'
import {Log} from '../log/Log'
import {PlayersPage} from '../players/Players'
import {Page} from '../shell/Page'
import {Safe} from '../shell/Safe'
import {SubNav} from '../shell/SubNav'
import {useServers} from '../state'
import {Empty, Failed, Heading, Loading} from '../ui'
import {ConsolePage} from './Console'
import {GamePage} from './Game'
import {NetworkPage} from './Network'
import {OptionsPage} from './Options'
import {StartupPage} from './Startup'
import {tabsOf} from './tabs'

/** An open server, with its tabs. */
export function ServerPage() {
  const {id = ''} = useParams(), {state, lost} = useServers(), {pathname} = useLocation(), server = state?.servers.find(one => one.id === id), [, , , head = '', rest = ''] = pathname.split('/')
  if (!server) return <Page>{state ? <Empty icon={ServerOff}>Este servidor não existe mais.</Empty> : lost ? <Failed>Sem contato com o daemon.</Failed> : <Loading/>}</Page>
  const tabs = tabsOf(server), now = head === 'editar' ? 'arquivos' : head //an open file belongs to the Arquivos tab
  return <>
    <SubNav label={'Partes do servidor ' + server.name} tabs={tabs.map(tab => [serverPath(id, tab.path), tab.name, tab.icon] as const)} now={serverPath(id, now)}/>
    <Page><Safe key={head} at={rest}><Parts server={server} has={path => tabs.some(tab => tab.path === path)}/></Safe></Page>
  </>
}

/** What each address of a server shows. One that it doesn't have leads to its console. */
const Parts = ({server, has}: {server: Server, has: (tab: string) => boolean}) => <Routes>
  <Route index element={<ConsolePage server={server}/>}/>
  {has('jogadores') && <Route path="jogadores" element={<PlayersPage server={server}/>}/>}
  {has('minecraft') && <Route path="minecraft" element={<GamePage server={server}/>}/>}
  {has('plugins') && <Route path="plugins" element={<Installed server={server}/>}/>}
  {has('plugins') && <Route path="plugins/buscar" element={<Search server={server}/>}/>}
  <Route path="arquivos/*" element={<Files server={server}/>}/>
  <Route path="editar/*" element={<FilePage server={server}/>}/>
  <Route path="agenda" element={<AgendaPage server={server}/>}/>
  <Route path="agenda/:schedule" element={<OpenedPage server={server}/>}/>
  <Route path="backups" element={<BackupsPage server={server}/>}/>
  <Route path="rede" element={<NetworkPage server={server}/>}/>
  <Route path="inicio" element={<StartupPage server={server}/>}/>
  <Route path="ajustes" element={<OptionsPage server={server}/>}/>
  <Route path="atividade" element={<><Heading title="Atividade"/><Log server={server.id}/></>}/>
  <Route path="*" element={<Navigate to={serverPath(server.id)} replace/>}/>
</Routes>
