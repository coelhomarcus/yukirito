import {Plus, Power, RefreshCw, RotateCw, Skull, Square} from 'lucide-react'
import {Link, useNavigate} from 'react-router'
import {serverPath} from '../address'
import {api} from '../api/client'
import type {Server} from '../api/types'
import {NewVersions} from '../github/NewVersions'
import {Mark} from '../marks/Mark'
import {act, useBusy, type Verb} from '../servers/actions'
import {Address, TONES} from '../servers/Header'
import {installing, isAlive, isReady, isRunning, kindOf, status, useServers, whyDown} from '../state'
import {Button, Choice, Dot, Failed, Heading, Loading, More} from '../ui'
import {Meter} from '../ui/Gauge'
import {cx} from '../ui/looks'
import {size} from '../words'
import {KindChoice, openCreate} from './Create'
import {KINDS} from './kinds'

/** In which group of the list a server is, from the first to the last. */
const GROUPS: [name: string, has: (server: Server) => boolean][] = [['Sem resposta', ({state}) => state === 'LOST'], ['Instalando', ({install}) => install === 'INSTALLING'], ['Ligados', isRunning], ['Desligados', () => true]]

/** The servers: those that are on first. */
export function Dashboard() {
  const {state, lost} = useServers()
  if (!state) return lost ? <Failed>Sem contato com o daemon.</Failed> : <Loading/>
  if (!state.servers.length) return <First/>
  const groups = GROUPS.map(([name], at) => [name, state.servers.filter(server => GROUPS.findIndex(([, has]) => has(server)) === at)] as const).filter(([, servers]) => servers.length)
  return <>
    <Heading title="Servidores"><Button look="main" icon={Plus} onClick={() => openCreate()}>Criar servidor</Button></Heading>
    <NewVersions/>
    <div className="grid grid-cols-1 gap-6">{groups.map(([name, servers]) => <section key={name}><h2 className="mb-2.5 flex items-center gap-2 text-base tracking-normal text-soft">{name}<span className="text-faint tabular-nums">{servers.length}</span></h2>
      <ul className="grid grid-cols-1 gap-2">{servers.map(server => <li key={server.id}><Card server={server}/></li>)}</ul></section>)}</div>
  </>
}

/** Without any server, the page is the choice of what the first one will be. */
function First() {
  const navigate = useNavigate()
  return <div className="mx-auto mt-[10vh] max-w-[720px]"><h1 className="text-center">Crie o primeiro servidor</h1><p className="mt-2 mb-7 text-center text-soft">O que ele vai ser? O programa é baixado de quem o faz, instalado e ligado sozinho.</p>
  <div className="grid gap-2">{KINDS.map(kind => <KindChoice key={kind.id} kind={kind} className="bg-card hover:bg-raised" onClick={() => kind.to ? navigate(kind.to) : openCreate(kind.id)}/>)}</div></div>
}

/** What is clicked stays above the link, which covers the whole card. */
const ABOVE = 'relative flex-none'
/** A server: what it is, where the players enter and, with it on, how much RAM it uses. The mark of one that is off is dimmed. How it is only shows when it isn't what its group already says. */
function Card({server}: {server: Server}) {
  const {id, name, software, memory, limit, install, state} = server, step = installing(server), why = whyDown(server), [mood, said] = status(server), [busy, work] = useBusy(), press = (action: Verb) => () => work(() => act(server, action)), off = !isRunning(server)
  const plain = state === 'LOST' || install === 'INSTALLING' || mood === 'off' || mood === 'on' && !server.outdated
  return <div className="group relative flex min-h-20 items-center gap-x-4.5 gap-y-3.5 rounded-surface bg-card py-3.5 pr-5 pl-4 transition-colors hover:bg-raised has-[[data-open]]:z-3 max-md:flex-wrap max-md:gap-x-3.5 max-md:pr-4">
    <Mark className={cx('transition-opacity duration-250', mood === 'off' && 'opacity-50 group-hover:opacity-100')} software={software} size={48}/>
    <div className="min-w-0 flex-1"><Link className="block text-lg leading-tight font-medium tracking-name wrap-anywhere before:absolute before:inset-0 before:rounded-surface focus-visible:outline-none focus-visible:before:outline-2 focus-visible:before:outline-offset-2 focus-visible:before:outline-ink" to={serverPath(id)}>{name}</Link>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-md text-soft">{!plain && <span className={cx('flex items-center gap-[7px]', TONES[mood])}><Dot mood={mood}/>{said}</span>}<span>{kindOf(server)}</span><Address server={server}/></div>
      {why && <p className="mt-1.5 text-md wrap-anywhere text-soft">{why}</p>}</div>
    {step ? <Use name={step.name} value={step.value} of={step.of} part={step.part} whole={step.whole}/> : isAlive(server) && <Use name="Memória RAM" value={size(memory)} of={'de ' + size(limit)} part={memory} whole={limit}/>}
    {install === 'FAILED' ? <Button className={cx(ABOVE, 'group-hover:bg-hover')} icon={RefreshCw} disabled={busy} onClick={() => work(() => api('reinstall', {server: id}))}>Tentar de novo</Button>
      : install === 'READY' && state !== 'LOST' && (off ? isReady(server) && <Button className={ABOVE} look="go" icon={Power} disabled={busy} onClick={press('start')}>Ligar</Button>
        : <More className={ABOVE} title={'Mais de ' + name}>{state === 'ON' && isReady(server) && <Choice icon={RotateCw} disabled={busy} onClick={press('restart')}>Reiniciar</Choice>}{state === 'STOPPING' ? <Choice icon={Skull} bad disabled={busy} onClick={press('kill')}>Encerrar à força</Choice> : <Choice icon={Square} bad disabled={busy} onClick={press('stop')}>Desligar</Choice>}</More>)}
  </div>
}

/** How much of something is used or done. On the phone it goes to the line below, with the whole width. */
const Use = ({name, value, of, part, whole}: {name: string, value: string, of?: string, part?: number, whole?: number}) => <div className="w-60 flex-none text-md text-soft tabular-nums max-md:order-1 max-md:w-full"><p className="flex justify-between gap-3">{name}<span className="text-right"><span className="text-ink">{value}</span> {of}</span></p><Meter className="mt-2 h-1.5 group-hover:bg-lit" part={part} whole={whole} label={name}/></div>
