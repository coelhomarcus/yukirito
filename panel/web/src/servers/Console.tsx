import {ChartLine, CircleAlert, Cpu, Gauge, HardDrive, MemoryStick, type LucideIcon} from 'lucide-react'
import {useState, type ReactNode} from 'react'
import {TIGHT} from '../admin/Overview'
import type {Server} from '../api/types'
import {useWatch} from '../api/watch'
import {installing, isAlive, kindOf, useServers} from '../state'
import {Note} from '../ui'
import {HOUR, Meter, MINUTE, Trend} from '../ui/Gauge'
import {cx, SURFACE} from '../ui/looks'
import {decimal, size} from '../words'
import {MissingNote} from '../addons/Missing'
import {FixIt} from './FixIt'
import {HistoryWindow} from './History'
import {Terminal} from './Terminal'

/** Close to the limit: it may already run out. */
const HIGH = .9

/** What it takes from the machine, and the console. */
export function ConsolePage({server}: {server: Server}) {
  const {install, error, problem, state, busy, progress} = server
  return <>
    {install === 'FAILED' ? <Note tone="bad" icon={CircleAlert}>{server.copying ? 'Não copiou' : 'Não instalou'}: {error}</Note> : problem && state === 'OFF' && <Note tone="bad" icon={CircleAlert} role="status" act={server.fix && <FixIt server={server} fix={server.fix}/>}>{problem}</Note>}
    <MissingNote server={server}/>
    {install === 'INSTALLING' || busy && progress ? <Installing server={server}/> : <Stats server={server}/>}
    <Terminal server={server}/>
  </>
}

/** How much is left to install, while it installs. */
function Installing({server}: {server: Server}) {
  const step = installing(server)
  return step && <section className={cx(SURFACE, 'mb-gap')} role="status"><header className="mb-3.5 flex min-h-[38px] flex-wrap items-center gap-x-2.5 gap-y-1"><h2>{server.busy || (server.copying ? 'Copiando os arquivos' : `Instalando o ${kindOf(server)}`)}</h2><small className="text-md text-faint tabular-nums">{step.name === 'Baixando' ? 'Baixando, ' : ''}{step.value} {step.of}</small></header>
    <Meter className="h-2" part={step.part} whole={step.whole} label="Quanto já foi"/><p className="mt-3 text-md text-faint">Pode sair desta página: isto continua sozinho. O que é feito aparece no console.</p></section>
}

/** Of the 20 that the game does in a second. Below the first, somebody already feels it, and below the second, everybody does. */
const LATE = 18, STUCK = 12
const pace = (tps: number) => tps >= LATE ? 'sem lag' : tps >= STUCK ? 'pouco lag' : 'muito lag'

/** The numbers that matter, each with how it went in the last hour. */
function Stats({server}: {server: Server}) {
  const {id, state, processor, memory, limit, disk, tps} = server, alive = isAlive(server), lost = state === 'LOST', {state: now} = useServers(), {diskFree, disk: whole} = now?.machine || {}
  const [opened, open] = useState(false), {data} = useWatch('usage', {server: id}, 30_000), hour = data?.points || [], most = Math.max(0, ...hour.map(one => one.processor)), top = Math.max(20, Math.ceil(most / 10) * 10)
  return <div className={cx('mb-gap grid gap-gap max-md:gap-2', server.ticks ? 'grid-cols-4 max-lg:grid-cols-2' : 'grid-cols-3')}>{opened && <HistoryWindow server={server} close={() => open(false)}/>}
    <Stat open={() => open(true)} icon={MemoryStick} name="Memória RAM" short="RAM" value={lost ? 'Sem dados' : size(alive ? memory : 0)} rest={!lost && `de ${size(limit)}`} tone={!lost && alive && memory > limit * HIGH ? 'warn' : undefined}>
      <Trend className={UNDER} label="Memória RAM na última hora" readings={hour.map(one => ({at: one.at, value: one.memory}))} span={HOUR} step={MINUTE} top={limit} say={size}/></Stat>
    <Stat open={() => open(true)} icon={Cpu} name="Processador" short="CPU" value={lost ? 'Sem dados' : !alive ? '0%' : processor === undefined ? 'Medindo' : decimal(processor) + '%'} rest={!lost && !(processor === undefined && alive) && 'da máquina'} tone={!lost && alive && (processor || 0) > HIGH * 100 ? 'bad' : undefined}>
      <Trend className={UNDER} label="Processador na última hora" readings={hour.map(one => ({at: one.at, value: one.processor}))} span={HOUR} step={MINUTE} top={top} say={value => decimal(value) + '%'}/></Stat>
    {server.ticks && <Stat open={() => open(true)} icon={Gauge} name="Ritmo do jogo (TPS)" short="Ritmo (TPS)" value={lost || alive && state === 'ON' && tps === undefined && server.seconds > 90 ? 'Sem dados' : !alive ? 'Desligado' : tps === undefined ? 'Medindo' : decimal(tps)} rest={!lost && alive && tps !== undefined && 'de 20, ' + pace(tps)} tone={!alive || tps === undefined || tps >= LATE ? undefined : tps >= STUCK ? 'warn' : 'bad'}>
      <Trend className={UNDER} label="Ritmo do jogo na última hora" readings={hour.flatMap(one => one.tps === undefined ? [] : [{at: one.at, value: one.tps}])} span={HOUR} step={MINUTE} top={20} say={value => decimal(value) + ' TPS'}/></Stat>}
    <Stat icon={HardDrive} name="Espaço em disco" short="Disco" value={disk === undefined ? 'Medindo' : size(disk)} rest={disk !== undefined && <>usados{diskFree !== undefined && <>, <span className={whole && diskFree < whole * TIGHT ? 'text-red' : undefined}>{size(diskFree)} livres</span></>}</>}>
      {disk !== undefined && diskFree !== undefined && <div className="mt-auto px-pad pt-4 pb-5"><Meter part={disk} whole={disk + diskFree} label="Quanto ele usa do disco que ainda tem lugar"/></div>}</Stat>
  </div>
}

/** The chart touches the bottom of the surface, and doesn't need a line there. */
const UNDER = 'mt-auto h-13 border-b-0'
const NUMBERS = {plain: 'text-ink', warn: 'text-yellow', bad: 'text-red'}
/** @param short the name on the phone, where there is only room for it and the number @param open shows how it went before the last hour. On the phone, the whole of it does */
const Stat = ({icon: Icon, name, short = name, open, value, rest, tone = 'plain', children}: {icon: LucideIcon, name: string, short?: string, open?: () => void, value: string, rest?: ReactNode, tone?: keyof typeof NUMBERS, children: ReactNode}) => <section className="relative flex min-w-0 flex-col overflow-hidden rounded-surface bg-card pt-4.5 max-md:rounded-[18px] max-md:py-3">
  {open && <button type="button" className="absolute top-3 right-3 z-1 grid size-8 place-items-center rounded-full text-faint transition-colors hover:bg-white/8 hover:text-ink max-md:inset-0 max-md:size-full max-md:place-items-start max-md:justify-items-end max-md:rounded-[18px] max-md:p-3 max-md:[&>svg]:size-3.5" data-tip="Ver 24 horas e 7 dias" aria-label={`Histórico de ${name}`} onClick={open}><ChartLine size={17} aria-hidden/></button>}
  <div className="px-pad max-md:px-3.5 md:pb-3"><h2 className="flex items-center gap-2 text-md font-normal tracking-normal text-soft max-md:text-sm"><Icon className="flex-none text-faint max-md:hidden" size={17} aria-hidden/><span className="max-md:hidden">{name}</span><span className="md:hidden">{short}</span></h2>
    <p className="mt-0.5 text-soft tabular-nums"><strong className={cx('text-[28px] leading-[1.2] tracking-[-.035em] max-md:text-lg max-md:tracking-name', NUMBERS[tone])}>{value}</strong>{rest && <span className="max-md:hidden"> {rest}</span>}</p></div>
  <div className="contents max-md:hidden">{children}</div></section>
