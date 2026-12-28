import {CircleAlert, Clock, Copy, Cpu, EthernetPort, HardDrive, MemoryStick, Power, RefreshCw, RotateCw, Skull, Square, type LucideIcon} from 'lucide-react'
import type {ReactNode} from 'react'
import {HOUR, MINUTE} from '../admin/Overview'
import {api} from '../api/client'
import type {Server} from '../api/types'
import {useWatch} from '../api/watch'
import {Mark} from '../marks/Mark'
import {installing, isAlive, isReady, isRunning, kindOf, status, useAddress} from '../state'
import {Block, Button, copy, Dot, Glyph, Note} from '../ui'
import {Meter, Trend} from '../ui/Gauge'
import {cx, SURFACE} from '../ui/looks'
import {decimal, duration, size} from '../words'
import {act, useBusy, type Verb} from './actions'
import {Terminal} from './Terminal'

/** Close to the limit: it may already run out. */
const HIGH = .9
/** The console and the numbers next to it, with the name and the buttons above in the same columns. */
const COLUMNS = 'grid grid-cols-[minmax(0,3fr)_minmax(300px,1fr)] gap-gap max-lg:grid-cols-1'
const PRESS = 'gap-[7px]! px-1.5! text-md'

/** The console in the middle, the buttons on top, the numbers on one side and how they went over time below. */
export function ConsolePage({server}: {server: Server}) {
  const {id, name, state, install, error, problem} = server, [busy, work] = useBusy(), off = !isRunning(server), ready = isReady(server), press = (action: Verb) => () => work(() => act(server, action))
  return <>
    <header className={cx(COLUMNS, 'mb-gap items-center')}>
      <div className="flex min-w-0 items-center gap-4.5 max-md:gap-3.5"><Mark className="max-md:size-12" software={server.software} size={56}/><div className="min-w-0"><h1 className="wrap-anywhere">{name}</h1><p className="mt-[5px] flex flex-wrap items-center gap-x-[9px] gap-y-0.5 text-soft"><Dot mood={status(server)[0]}/>{kindOf(server)}, {status(server)[1].toLowerCase()}</p></div></div>
      <div className="grid grid-cols-[repeat(3,auto)] gap-1.5"><Button className={PRESS} look={off && ready ? 'go' : undefined} icon={Power} disabled={busy || !off || !ready} onClick={press('start')}>Ligar</Button>
        <Button className={PRESS} icon={RotateCw} disabled={busy || state !== 'ON' || !ready} onClick={press('restart')}>Reiniciar</Button>
        {state === 'STOPPING' ? <Button className={PRESS} look="risky" icon={Skull} disabled={busy} title="Encerrar à força" onClick={press('kill')}>Encerrar</Button> : <Button className={PRESS} look="risky" icon={Square} disabled={busy || off || state === 'LOST'} onClick={press('stop')}>Desligar</Button>}</div>
    </header>
    {install === 'FAILED' ? <Note tone="bad" icon={CircleAlert} act={<Button icon={RefreshCw} disabled={busy} onClick={() => work(() => api('reinstall', {server: id}))}>Tentar de novo</Button>}>Não instalou: {error}</Note>
      : problem && state === 'OFF' && <Note tone="bad" icon={CircleAlert} role="status">{problem}</Note>}
    <Installing server={server}/>
    <div className={COLUMNS}><Terminal server={server}/><Stats server={server}/></div>
    <Charts server={server}/>
  </>
}

/** How much is left to install, while it installs. */
function Installing({server}: {server: Server}) {
  const step = installing(server)
  return step && <section className={cx(SURFACE, 'mb-gap')} role="status"><header className="mb-3.5 flex min-h-[38px] flex-wrap items-center gap-x-2.5 gap-y-1"><h2>Instalando o {kindOf(server)}</h2><small className="text-md text-faint tabular-nums">{step.name === 'Baixando' ? 'Baixando, ' : ''}{step.value} {step.of}</small></header>
    <Meter className="h-2" part={step.part} whole={step.whole} label="Quanto já baixou"/><p className="mt-3 text-md text-faint">Pode sair desta página: a instalação continua sozinha. O que ela faz aparece no console.</p></section>
}

/** The numbers of now, one below the other. */
function Stats({server}: {server: Server}) {
  const {state, seconds, processor, memory, limit, disk, crashes} = server, on = state === 'ON', alive = isAlive(server), lost = state === 'LOST', address = useAddress()(server)
  return <div className="grid auto-rows-fr gap-2 max-lg:grid-cols-2 max-md:*:first:col-span-full">
    <Stat icon={EthernetPort} name="Endereço" act={() => copy(address, 'Endereço copiado.')}>{address}</Stat>
    <Stat icon={Clock} name={!on ? 'Estado' : crashes ? `Ligado há, caiu ${crashes}×` : 'Ligado há'} tone={on && crashes ? 'warn' : undefined}>{on ? duration(seconds) : status(server)[1]}</Stat>
    <Stat icon={Cpu} name="Uso do processador" tone={alive && (processor || 0) > HIGH * 100 ? 'bad' : undefined} meter={lost ? undefined : [alive && processor || 0, 100]}>{lost ? 'Sem resposta' : !alive ? '0%' : processor === undefined ? 'Medindo' : decimal(processor) + '%'}</Stat>
    <Stat icon={MemoryStick} name="Memória RAM" of={!lost && size(limit)} tone={alive && memory > limit * HIGH ? 'warn' : undefined} meter={lost ? undefined : [alive ? memory : 0, limit]}>{lost ? 'Sem resposta' : size(alive ? memory : 0)}</Stat>
    <Stat icon={HardDrive} name="Espaço em disco">{disk === undefined ? 'Medindo' : size(disk)}</Stat>
  </div>
}

function Stat({icon: Icon, name, of, tone, meter, act, children}: {icon: LucideIcon, name: string, of?: ReactNode, meter?: [part: number, whole: number], tone?: 'warn' | 'bad', act?: () => void, children: ReactNode}) {
  const look = 'flex min-h-17 w-full items-center gap-3.5 rounded-surface bg-card py-2.5 pr-4.5 pl-3 text-left max-md:min-h-[62px] max-md:gap-2.5 max-md:py-2 max-md:pr-3 max-md:pl-2.5'
  const all = <><Glyph className="size-11 max-md:size-9" icon={Icon} tone={tone}/><span className="min-w-0 flex-1"><small className="block text-sm text-soft">{name}</small><b className="block text-lg tabular-nums wrap-anywhere max-md:text-base">{children}{of && <span className="text-sm font-normal text-faint"> / {of}</span>}</b>{meter && <Meter className="mt-1.5 h-1" part={meter[0]} whole={meter[1]}/>}</span>{act && <Copy size={16} className="text-faint" aria-hidden/>}</>
  return act ? <button type="button" className={cx(look, 'transition-colors hover:bg-raised')} title="Copiar" onClick={act}>{all}</button> : <div className={look}>{all}</div>
}

/** What it took from the machine in the last hour. */
function Charts({server: {id, limit}}: {server: Server}) {
  const {data} = useWatch('usage', {server: id}, 30_000), hour = data?.hour || [], most = Math.max(0, ...hour.map(one => one.processor)), top = Math.max(20, Math.ceil(most / 10) * 10)
  return <div className="mt-gap grid grid-cols-2 gap-gap max-md:grid-cols-1">
    <Block title="Processador" note={hour.length ? `até ${decimal(most)}% em 1 hora` : 'a última hora'}><Trend label="Processador na última hora" readings={hour.map(one => ({at: one.at, value: one.processor}))} span={HOUR} step={MINUTE} top={top} say={value => decimal(value) + '%'}/></Block>
    <Block title="Memória RAM" note={`de ${size(limit)}, em 1 hora`}><Trend label="Memória RAM na última hora" readings={hour.map(one => ({at: one.at, value: one.memory}))} span={HOUR} step={MINUTE} top={limit} say={size}/></Block>
  </div>
}
