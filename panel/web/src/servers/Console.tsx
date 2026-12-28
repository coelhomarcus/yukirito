import {CircleAlert, Cpu, HardDrive, MemoryStick, type LucideIcon} from 'lucide-react'
import type {ReactNode} from 'react'
import {HOUR, MINUTE, TIGHT} from '../admin/Overview'
import type {Server} from '../api/types'
import {useWatch} from '../api/watch'
import {installing, isAlive, kindOf, useServers} from '../state'
import {Note} from '../ui'
import {Meter, Trend} from '../ui/Gauge'
import {cx, SURFACE} from '../ui/looks'
import {decimal, size} from '../words'
import {MissingNote} from '../addons/Missing'
import {Terminal} from './Terminal'

/** Close to the limit: it may already run out. */
const HIGH = .9

/** What it takes from the machine, and the console. */
export function ConsolePage({server}: {server: Server}) {
  const {install, error, problem, state, busy, progress} = server
  return <>
    {install === 'FAILED' ? <Note tone="bad" icon={CircleAlert}>Não instalou: {error}</Note> : problem && state === 'OFF' && <Note tone="bad" icon={CircleAlert} role="status">{problem}</Note>}
    <MissingNote server={server}/>
    {install === 'INSTALLING' || busy && progress ? <Installing server={server}/> : <Stats server={server}/>}
    <Terminal server={server}/>
  </>
}

/** How much is left to install, while it installs. */
function Installing({server}: {server: Server}) {
  const step = installing(server)
  return step && <section className={cx(SURFACE, 'mb-gap')} role="status"><header className="mb-3.5 flex min-h-[38px] flex-wrap items-center gap-x-2.5 gap-y-1"><h2>{server.busy || `Instalando o ${kindOf(server)}`}</h2><small className="text-md text-faint tabular-nums">{step.name === 'Baixando' ? 'Baixando, ' : ''}{step.value} {step.of}</small></header>
    <Meter className="h-2" part={step.part} whole={step.whole} label="Quanto já baixou"/><p className="mt-3 text-md text-faint">Pode sair desta página: isto continua sozinho. O que é feito aparece no console.</p></section>
}

/** The three numbers that matter, each with how it went in the last hour. */
function Stats({server}: {server: Server}) {
  const {id, state, processor, memory, limit, disk} = server, alive = isAlive(server), lost = state === 'LOST', {state: now} = useServers(), {diskFree, disk: whole} = now?.machine || {}
  const {data} = useWatch('usage', {server: id}, 30_000), hour = data?.hour || [], most = Math.max(0, ...hour.map(one => one.processor)), top = Math.max(20, Math.ceil(most / 10) * 10)
  return <div className="mb-gap grid grid-cols-3 gap-gap max-md:gap-2">
    <Stat icon={MemoryStick} name="Memória RAM" short="RAM" value={lost ? 'Sem dados' : size(alive ? memory : 0)} rest={!lost && `de ${size(limit)}`} tone={!lost && alive && memory > limit * HIGH ? 'warn' : undefined}>
      <Trend className={UNDER} label="Memória RAM na última hora" readings={hour.map(one => ({at: one.at, value: one.memory}))} span={HOUR} step={MINUTE} top={limit} say={size}/></Stat>
    <Stat icon={Cpu} name="Processador" value={lost ? 'Sem dados' : !alive ? '0%' : processor === undefined ? 'Medindo' : decimal(processor) + '%'} rest={!lost && !(processor === undefined && alive) && 'da máquina'} tone={!lost && alive && (processor || 0) > HIGH * 100 ? 'bad' : undefined}>
      <Trend className={UNDER} label="Processador na última hora" readings={hour.map(one => ({at: one.at, value: one.processor}))} span={HOUR} step={MINUTE} top={top} say={value => decimal(value) + '%'}/></Stat>
    <Stat icon={HardDrive} name="Espaço em disco" short="Disco" value={disk === undefined ? 'Medindo' : size(disk)} rest={disk !== undefined && <>usados{diskFree !== undefined && <>, <span className={whole && diskFree < whole * TIGHT ? 'text-red' : undefined}>{size(diskFree)} livres</span></>}</>}>
      {disk !== undefined && diskFree !== undefined && <div className="mt-auto px-pad pt-4 pb-5"><Meter part={disk} whole={disk + diskFree} label="Quanto ele usa do disco que ainda tem lugar"/></div>}</Stat>
  </div>
}

/** The chart touches the bottom of the surface, and doesn't need a line there. */
const UNDER = 'mt-3 h-13 border-b-0'
const NUMBERS = {plain: 'text-ink', warn: 'text-yellow', bad: 'text-red'}
/** @param short the name on the phone, where there is only room for it and the number */
const Stat = ({icon: Icon, name, short = name, value, rest, tone = 'plain', children}: {icon: LucideIcon, name: string, short?: string, value: string, rest?: ReactNode, tone?: keyof typeof NUMBERS, children: ReactNode}) => <section className="flex min-w-0 flex-col overflow-hidden rounded-surface bg-card pt-4.5 max-md:rounded-[18px] max-md:py-3">
  <div className="px-pad max-md:px-3.5"><h2 className="flex items-center gap-2 text-md font-normal tracking-normal text-soft max-md:text-sm"><Icon className="flex-none text-faint max-md:hidden" size={17} aria-hidden/><span className="max-md:hidden">{name}</span><span className="md:hidden">{short}</span></h2>
    <p className="mt-0.5 text-soft tabular-nums"><strong className={cx('text-[28px] leading-[1.2] tracking-[-.035em] max-md:text-lg max-md:tracking-name', NUMBERS[tone])}>{value}</strong>{rest && <span className="max-md:hidden"> {rest}</span>}</p></div>
  <div className="contents max-md:hidden">{children}</div></section>
