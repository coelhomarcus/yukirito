import {Cpu, EthernetPort, HardDrive, MemoryStick, Plus, ServerIcon, type LucideIcon} from 'lucide-react'
import type {ReactNode} from 'react'
import {link} from '../address'
import type {Server} from '../api/types'
import {addressOf, kindOf, status, useServers} from '../state'
import {Button, Failed, Heading, Loading} from '../ui'
import {decimal, size} from '../words'
import {openCreate} from './Create'
import './home.css'

/** Os servidores, um por cartão. */
export function Dashboard() {
  const {state, lost} = useServers()
  if (!state) return lost ? <Failed>Sem contato com o daemon.</Failed> : <Loading/>
  if (!state.servers.length) return <div className="empty first"><ServerIcon size={34} strokeWidth={1.5} aria-hidden/><h1>Nenhum servidor ainda</h1><p>Escolha o programa e a versão, e ele é instalado sozinho.</p><Button look="main" icon={Plus} onClick={openCreate}>Criar servidor</Button></div>
  return <>
    <Heading title="Servidores"><Button look="main" icon={Plus} onClick={openCreate}>Criar servidor</Button></Heading>
    <ul className="servers">{state.servers.map(server => <li key={server.id}><Card server={server}/></li>)}</ul>
  </>
}

/** Um servidor: o que ele é, onde ouve e quanto toma. A borda da direita diz o estado dele. */
function Card({server}: {server: Server}) {
  const {id, name, state, memory, limit, processor, disk, port} = server, on = state === 'ON', [mood, said] = status(server)
  return <a className={'server ' + mood} href={link('servidor', id)}>
    <span className="glyph"><ServerIcon size={20} aria-hidden/></span>
    <span className="named"><b>{name}</b><small>{kindOf(server)}, {said[0]!.toLowerCase() + said.slice(1)}</small></span>
    <span className="address" title={addressOf(server)}><EthernetPort size={17} aria-hidden/>{port}</span>
    <Used icon={Cpu} name="Processador">{on && processor !== undefined && decimal(processor) + '%'}</Used>
    <Used icon={MemoryStick} name="Memória" of={size(limit)}>{on && size(memory)}</Used>
    <Used icon={HardDrive} name="Disco">{disk !== undefined && size(disk)}</Used>
  </a>
}

const Used = ({icon: Icon, name, of, children}: {icon: LucideIcon, name: string, of?: string, children?: ReactNode}) =>
  <span className="used" title={name}>{children !== undefined && children !== false && <><span><Icon size={17} aria-label={name}/>{children}</span>{of && <small>de {of}</small>}</>}</span>
