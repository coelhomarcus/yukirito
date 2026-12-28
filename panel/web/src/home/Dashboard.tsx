import {Plus, Power, RefreshCw} from 'lucide-react'
import type {ReactNode} from 'react'
import {link} from '../address'
import {api} from '../api/client'
import type {Server} from '../api/types'
import {useWatch} from '../api/watch'
import {kindIn, Mark} from '../marks/Mark'
import {act, useBusy} from '../servers/actions'
import {installing, isAlive, isReady, isRunning, kindOf, status, useServers, whyDown} from '../state'
import {Button, Dot, Failed, Heading, Loading} from '../ui'
import {Meter} from '../ui/Gauge'
import {decimal, size} from '../words'
import {openCreate} from './Create'
import './home.css'

/** The servers, one per card. */
export function Dashboard() {
  const {state, lost} = useServers()
  if (!state) return lost ? <Failed>Sem contato com o daemon.</Failed> : <Loading/>
  if (!state.servers.length) return <First/>
  return <>
    <Heading title="Servidores"><Button look="main" icon={Plus} onClick={() => openCreate()}>Criar servidor</Button></Heading>
    <ul className="servers">{state.servers.map(server => <li key={server.id}><Card server={server}/></li>)}</ul>
  </>
}

/** Without any server, the page is the choice of the program of the first one. */
function First() {
  const {data} = useWatch('software', {}, 300_000)
  return <div className="first"><h1>Crie o primeiro servidor</h1><p>Escolha o programa. Ele é baixado de quem o faz, instalado e ligado sozinho.</p>
    {data ? <div className="programs">{data.software.map(({id, name}) => <button key={id} type="button" className="program" onClick={() => openCreate(id)}><Mark software={id} size={40}/><span><b>{name}</b><small>{kindIn(id)}</small></span></button>)}</div> : <Loading/>}</div>
}

/** A server: what it is, how it is, where it listens and how much it takes. The mark of one that is off is dimmed, and Ligar takes the place of what it would use. */
function Card({server}: {server: Server}) {
  const {id, name, software, memory, limit, processor, disk, port, internal, install} = server, on = isAlive(server), step = installing(server), why = whyDown(server), [mood, said] = status(server), [busy, work] = useBusy()
  return <div className={'server ' + mood}>
    <Mark software={software} size={48}/>
    <span className="named"><a href={link('servidor', id)}>{name}</a><small>{kindOf(server)}<span className="also" aria-hidden><Dot mood={mood}/>{said}</span></small></span>
    <span className="mood"><Dot mood={mood}/>{said}</span>
    <Used name="Porta">{port}{internal && <i>só o proxy</i>}</Used>
    <Used name="Disco">{disk !== undefined && size(disk)}</Used>
    {step ? <Used wide name={step.name} under={<Meter part={step.part} whole={step.whole}/>}>{step.value}{step.of && <i>{step.of}</i>}</Used>
      : install === 'FAILED' ? <span className="turn"><Button small icon={RefreshCw} disabled={busy} onClick={() => work(() => api('reinstall', {server: id}))}>Tentar de novo</Button></span>
      : isReady(server) && !isRunning(server) ? <span className="turn"><Button small icon={Power} disabled={busy} onClick={() => work(() => act(server, 'start'))}>Ligar</Button></span> : <>
      <Used name="Processador">{on && processor !== undefined && decimal(processor) + '%'}</Used>
      <Used name="RAM" under={on && <Meter part={memory} whole={limit}/>}>{on && <>{size(memory)}<i>de {size(limit)}</i></>}</Used></>}
    {why && <p className="why">{why}</p>}
  </div>
}

const Used = ({name, wide, under, children}: {name: string, wide?: boolean, under?: ReactNode, children?: ReactNode}) => <span className={'used' + (wide ? ' wide' : '')}>{children !== undefined && children !== false && <><small>{name}</small><span>{children}</span>{under}</>}</span>
