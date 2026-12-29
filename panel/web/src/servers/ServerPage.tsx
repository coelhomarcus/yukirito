import {ServerOff} from 'lucide-react'
import {Navigate, Route, Routes, useLocation, useParams} from 'react-router'
import {Installed} from '../addons/Installed'
import {ProjectPage} from '../addons/ProjectPage'
import {Search} from '../addons/Search'
import {fileAt, GONE, serverPath} from '../address'
import {AgendaPage, OpenedPage} from '../agenda/Agenda'
import type {Server} from '../api/types'
import {BackupsPage} from '../backups/Backups'
import {Config} from '../config/Config'
import {Files} from '../files/Files'
import {PlayersPage} from '../players/Players'
import {Page} from '../shell/Page'
import {Safe} from '../shell/Safe'
import {useServers} from '../state'
import {Empty, Failed, Loading} from '../ui'
import {ConsolePage} from './Console'
import {Header} from './Header'
import {tabsOf, type TabPath} from './tabs'

/** An open server: its header, with the tabs, and what is in the open one. */
export function ServerPage() {
  const {id = ''} = useParams(), {state, lost} = useServers(), {pathname} = useLocation(), server = state?.servers.find(one => one.id === id), [, , , head = '', rest = ''] = pathname.split('/')
  if (!server) return <Page>{state ? <Empty icon={ServerOff}>Este servidor não existe mais.</Empty> : lost ? <Failed>Sem contato com o daemon.</Failed> : <Loading/>}</Page>
  const tabs = tabsOf(server)
  return <>
    <Header server={server} now={head}/>
    <Page filled={head === 'arquivos'}><Safe key={head} at={rest}><Parts server={server} has={path => tabs.some(tab => tab.path === path)}/></Safe></Page>
  </>
}

/** What each address of a server shows. One that it doesn't have leads to its console. */
const Parts = ({server, has}: {server: Server, has: (tab: TabPath) => boolean}) => <Routes>
  <Route index element={<ConsolePage server={server}/>}/>
  {has('jogadores') && <Route path="jogadores/:group?" element={<PlayersPage server={server}/>}/>}
  {has('plugins') && <Route path="plugins" element={<Installed server={server}/>}/>}
  {has('plugins') && <Route path="plugins/buscar" element={<Search server={server}/>}/>}
  {has('plugins') && <Route path="plugins/buscar/:project" element={<ProjectPage server={server}/>}/>}
  {has('datapacks') && <Route path="datapacks" element={<Installed server={server} packs/>}/>}
  {has('datapacks') && <Route path="datapacks/buscar" element={<Search server={server} packs/>}/>}
  {has('datapacks') && <Route path="datapacks/buscar/:project" element={<ProjectPage server={server} packs/>}/>}
  <Route path="arquivos/*" element={<Files key={server.id} server={server}/>}/>
  <Route path="editar/*" element={<Edited server={server.id}/>}/>
  <Route path="backups" element={<BackupsPage server={server}/>}/>
  <Route path="agenda" element={<AgendaPage server={server}/>}/>
  <Route path="agenda/:schedule" element={<OpenedPage server={server}/>}/>
  <Route path="configuracoes/*" element={<Config server={server}/>}/>
  {Object.entries(GONE).map(([path, now]) => <Route key={path} path={path} element={<Navigate to={serverPath(server.id, now)} replace/>}/>)}
  <Route path="*" element={<Navigate to={serverPath(server.id)} replace/>}/>
</Routes>

/** Where a file was edited before, for who kept the address. */
const Edited = ({server}: {server: string}) => <Navigate to={fileAt(server, useParams()['*'] || '')} replace/>
