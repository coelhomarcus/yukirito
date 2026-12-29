import {Plus} from 'lucide-react'
import type {ReactNode} from 'react'
import {useNavigate} from 'react-router'
import type {Server} from '../api/types'
import {NewVersions} from '../github/NewVersions'
import {isRunning, useServers} from '../state'
import {Button, Failed, Heading, Loading} from '../ui'
import {Card} from './Card'
import {KindChoice, openCreate} from './Create'
import {KINDS} from './kinds'
import {NetworkCard} from './NetworkCard'
import {networksOf} from './networks'

/** In which group of the list a server is, from the first to the last. */
const GROUPS: [name: string, has: (server: Server) => boolean][] = [['Sem resposta', ({state}) => state === 'LOST'], ['Instalando', ({install}) => install === 'INSTALLING'], ['Ligados', isRunning], ['Desligados', () => true]]

/** The servers: the networks, each one in a single card, and then the others, those that are on first. */
export function Dashboard() {
  const {state, lost} = useServers()
  if (!state) return lost ? <Failed>Sem contato com o daemon.</Failed> : <Loading/>
  if (!state.servers.length) return <First/>
  const networks = networksOf(state.servers), loose = state.servers.filter(server => !networks.some(({servers}) => servers.includes(server)))
  const groups = GROUPS.map(([name], at) => [name, loose.filter(server => GROUPS.findIndex(([, has]) => has(server)) === at)] as const).filter(([, servers]) => servers.length)
  return <>
    <Heading title="Servidores"><Button look="main" icon={Plus} onClick={() => openCreate()}>Criar servidor</Button></Heading>
    <NewVersions told={networks.map(({project}) => project || '')}/>
    <div className="grid grid-cols-1 gap-6">{networks.length > 0 && <Group name="Redes" count={networks.length}>{networks.map(network => <li key={network.id}><NetworkCard network={network}/></li>)}</Group>}
      {groups.map(([name, servers]) => <Group key={name} name={name} count={servers.length}>{servers.map(server => <li key={server.id}><Card server={server}/></li>)}</Group>)}</div>
  </>
}

const Group = ({name, count, children}: {name: string, count: number, children: ReactNode}) => <section><h2 className="mb-2.5 flex items-center gap-2 text-base tracking-normal text-soft">{name}<span className="text-faint tabular-nums">{count}</span></h2><ul className="grid grid-cols-1 gap-2">{children}</ul></section>

/** Without any server, the page is the choice of what the first one will be. */
function First() {
  const navigate = useNavigate()
  return <div className="mx-auto mt-[10vh] max-w-[720px]"><h1 className="text-center">Crie o primeiro servidor</h1><p className="mt-2 mb-7 text-center text-soft">O que ele vai ser? O programa é baixado de quem o faz, instalado e ligado sozinho.</p>
  <div className="grid gap-2">{KINDS.map(kind => <KindChoice key={kind.id} kind={kind} className="bg-card hover:bg-raised" onClick={() => kind.to ? navigate(kind.to) : openCreate(kind.id)}/>)}</div></div>
}
