import {Plus, Power, RefreshCw} from 'lucide-react'
import type {ReactNode} from 'react'
import {Link} from 'react-router'
import {serverPath} from '../address'
import {api} from '../api/client'
import type {Server} from '../api/types'
import {useWatch} from '../api/watch'
import {Mark} from '../marks/Mark'
import {act, useBusy} from '../servers/actions'
import {installing, isAlive, isReady, isRunning, kindOf, status, useServers, whyDown, type Mood} from '../state'
import {Button, Dot, Failed, Heading, Loading} from '../ui'
import {Meter} from '../ui/Gauge'
import {cx} from '../ui/looks'
import {decimal, size} from '../words'
import {openCreate, PROGRAM, PROGRAMS, ProgramName} from './Create'

/** The servers, one per card. */
export function Dashboard() {
  const {state, lost} = useServers()
  if (!state) return lost ? <Failed>Sem contato com o daemon.</Failed> : <Loading/>
  if (!state.servers.length) return <First/>
  return <>
    <Heading title="Servidores"><Button look="main" icon={Plus} onClick={() => openCreate()}>Criar servidor</Button></Heading>
    <ul className="@container grid grid-cols-1 gap-2">{state.servers.map(server => <li key={server.id}><Card server={server}/></li>)}</ul>
  </>
}

/** Without any server, the page is the choice of the program of the first one. */
function First() {
  const {data} = useWatch('software', {}, 300_000)
  return <div className="mx-auto mt-[12vh] max-w-[820px] text-center"><h1>Crie o primeiro servidor</h1><p className="mt-2 mb-7 text-soft">Escolha o programa. Ele é baixado de quem o faz, instalado e ligado sozinho.</p>
    {data ? <div className={PROGRAMS}>{data.software.map(({id, name}) => <button key={id} type="button" className={cx(PROGRAM, 'min-h-18 rounded-[20px] bg-card p-3.5 hover:bg-raised')} onClick={() => openCreate(id)}><Mark software={id} size={40}/><ProgramName id={id} name={name}/></button>)}</div> : <Loading/>}</div>
}

/** The state, in the color of the words. */
const TONES: Record<Mood, string> = {on: 'text-green', busy: 'text-yellow', fail: 'text-red', off: 'text-soft'}
/** What is clicked stays above the link, which covers the whole card. */
const TURN = 'relative col-span-2 justify-self-end @max-[701px]:order-2 @max-[701px]:ml-auto', TURNING = 'group-hover:bg-hover not-disabled:hover:bg-green-fill!'
/** A server: what it is, how it is, where it listens and how much it takes. The mark of one that is off is dimmed, and Ligar takes the place of what it would use. */
function Card({server}: {server: Server}) {
  const {id, name, software, memory, limit, processor, disk, port, internal, install} = server, on = isAlive(server), step = installing(server), why = whyDown(server), [mood, said] = status(server), [busy, work] = useBusy()
  return <div className="group relative grid min-h-20 grid-cols-[48px_minmax(0,1fr)_160px_76px_76px_80px_124px] items-center gap-x-4.5 rounded-surface bg-card py-3 pr-6 pl-4 transition hover:bg-raised has-[a:active]:scale-[.995] @max-[901px]:grid-cols-[48px_minmax(0,1fr)_116px_60px_62px_74px_116px] @max-[901px]:gap-x-3 @max-[701px]:flex @max-[701px]:flex-wrap @max-[701px]:gap-x-3.5 @max-[701px]:gap-y-[7px] @max-[701px]:p-4 @max-[701px]:before:order-1 @max-[701px]:before:shrink-0 @max-[701px]:before:basis-full">
    <Mark className={cx('transition-opacity duration-250', mood === 'off' && 'opacity-50 group-hover:opacity-100')} software={software} size={48}/>
    <span className="min-w-0 @max-[701px]:flex-[1_1_0]"><Link className="block text-lg font-medium tracking-name wrap-anywhere before:absolute before:inset-0 before:rounded-surface focus-visible:outline-none focus-visible:before:outline-2 focus-visible:before:outline-offset-2 focus-visible:before:outline-ink" to={serverPath(id)}>{name}</Link>
      {/* on the phone, the state goes next to the program, and the numbers and the button to the line below */}
      <small className="mt-px block text-md text-soft @max-[701px]:flex @max-[701px]:flex-wrap @max-[701px]:gap-x-3">{kindOf(server)}<span className={cx('hidden items-center gap-[7px] @max-[701px]:flex', TONES[mood])} aria-hidden><Dot mood={mood}/>{said}</span></small></span>
    <span className={cx('flex items-center gap-[9px] text-md leading-[1.3] @max-[701px]:hidden', TONES[mood])}><Dot mood={mood}/>{said}</span>
    <Used name="Porta">{port}{internal && <Of>só o proxy</Of>}</Used>
    <Used name="Disco">{disk !== undefined && size(disk)}</Used>
    {step ? <Used wide name={step.name} under={<Meter className={UNDER + ' @max-[701px]:static @max-[701px]:mt-[7px]'} part={step.part} whole={step.whole}/>}>{step.value}{step.of && <i className={OF}>{step.of}</i>}</Used>
      : install === 'FAILED' ? <span className={TURN}><Button className={TURNING} small icon={RefreshCw} disabled={busy} onClick={() => work(() => api('reinstall', {server: id}))}>Tentar de novo</Button></span>
      : isReady(server) && !isRunning(server) ? <span className={TURN}><Button className={TURNING} small icon={Power} disabled={busy} onClick={() => work(() => act(server, 'start'))}>Ligar</Button></span> : <>
      <Used name="Processador">{on && processor !== undefined && decimal(processor) + '%'}</Used>
      <Used name="RAM" under={on && <Meter className={UNDER + ' @max-[701px]:hidden'} part={memory} whole={limit}/>}>{on && <>{size(memory)}<Of>de {size(limit)}</Of></>}</Used></>}
    {why && <p className="col-[2/-1] mt-2 text-md wrap-anywhere text-soft @max-[701px]:order-3 @max-[701px]:m-0 @max-[701px]:basis-full">{why}</p>}
  </div>
}

const OF = 'ml-[5px] text-xs text-faint not-italic', UNDER = 'absolute top-[calc(100%+4px)] h-1 group-hover:bg-lit'
const Of = ({children}: {children: ReactNode}) => <i className={cx(OF, '@max-[701px]:hidden')}>{children}</i>
const Used = ({name, wide, under, children}: {name: string, wide?: boolean, under?: ReactNode, children?: ReactNode}) => <span className={cx('relative min-w-0 whitespace-nowrap tabular-nums @max-[701px]:order-2 @max-[701px]:text-md @max-[701px]:empty:hidden', wide ? 'col-span-2 @max-[701px]:flex-[1_1_40%]' : '@max-[701px]:flex-[0_0_calc(25%-10.5px)]')}>{children !== undefined && children !== false && <><small className="block text-xs leading-[1.3] text-faint">{name}</small><span>{children}</span>{under}</>}</span>
