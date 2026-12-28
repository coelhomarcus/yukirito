import {CircleAlert, Clock, Copy, Cpu, EthernetPort, HardDrive, MemoryStick, Power, RefreshCw, RotateCw, Skull, Square, type LucideIcon} from 'lucide-react'
import type {ReactNode} from 'react'
import {HOUR, MINUTE} from '../admin/Overview'
import {api} from '../api/client'
import type {Server} from '../api/types'
import {useWatch} from '../api/watch'
import {Mark} from '../marks/Mark'
import {installing, isAlive, isReady, isRunning, kindOf, status, useAddress} from '../state'
import {Block, Button, copy, Dot} from '../ui'
import {Meter, Trend} from '../ui/Gauge'
import {decimal, duration, size} from '../words'
import {act, useBusy, type Verb} from './actions'
import {Terminal} from './Terminal'

/** Close to the limit: it may already run out. */
const HIGH = .9

/** The console in the middle, the buttons on top, the numbers on one side and how they went over time below. */
export function ConsolePage({server}: {server: Server}) {
  const {id, name, state, install, error, problem} = server, [busy, work] = useBusy(), off = !isRunning(server), ready = isReady(server), press = (action: Verb) => () => work(() => act(server, action))
  return <>
    <header className="server-head">
      <div className="who"><Mark software={server.software} size={56}/><div><h1>{name}</h1><p><Dot mood={status(server)[0]}/>{kindOf(server)}, {status(server)[1].toLowerCase()}</p></div></div>
      <div className="power"><Button look={off && ready ? 'go' : undefined} icon={Power} disabled={busy || !off || !ready} onClick={press('start')}>Ligar</Button>
        <Button icon={RotateCw} disabled={busy || state !== 'ON' || !ready} onClick={press('restart')}>Reiniciar</Button>
        {state === 'STOPPING' ? <Button look="risky" icon={Skull} disabled={busy} title="Encerrar à força" onClick={press('kill')}>Encerrar</Button> : <Button look="risky" icon={Square} disabled={busy || off || state === 'LOST'} onClick={press('stop')}>Desligar</Button>}</div>
    </header>
    {install === 'FAILED' ? <div className="note bad"><CircleAlert size={20} aria-hidden/><p>Não instalou: {error}</p><Button icon={RefreshCw} disabled={busy} onClick={() => work(() => api('reinstall', {server: id}))}>Tentar de novo</Button></div>
      : problem && state === 'OFF' && <div className="note bad" role="status"><CircleAlert size={20} aria-hidden/><p>{problem}</p></div>}
    <Installing server={server}/>
    <div className="console"><Terminal server={server}/><Stats server={server}/></div>
    <Charts server={server}/>
  </>
}

/** How much is left to install, while it installs. */
function Installing({server}: {server: Server}) {
  const step = installing(server)
  return step && <section className="block installing" role="status"><header><h2>Instalando o {kindOf(server)}</h2><small>{step.name === 'Baixando' ? 'Baixando, ' : ''}{step.value} {step.of}</small></header>
    <Meter part={step.part} whole={step.whole} label="Quanto já baixou"/><p>Pode sair desta página: a instalação continua sozinha. O que ela faz aparece no console.</p></section>
}

/** The numbers of now, one below the other. */
function Stats({server}: {server: Server}) {
  const {state, seconds, processor, memory, limit, disk, crashes} = server, on = state === 'ON', alive = isAlive(server), lost = state === 'LOST', address = useAddress()(server)
  return <div className="stats">
    <Stat icon={EthernetPort} name="Endereço" act={() => copy(address, 'Endereço copiado.')}>{address}</Stat>
    <Stat icon={Clock} name={!on ? 'Estado' : crashes ? `Ligado há, caiu ${crashes}×` : 'Ligado há'} tone={on && crashes ? 'warn' : undefined}>{on ? duration(seconds) : status(server)[1]}</Stat>
    <Stat icon={Cpu} name="Uso do processador" tone={alive && (processor || 0) > HIGH * 100 ? 'bad' : undefined} meter={lost ? undefined : [alive && processor || 0, 100]}>{lost ? 'Sem resposta' : !alive ? '0%' : processor === undefined ? 'Medindo' : decimal(processor) + '%'}</Stat>
    <Stat icon={MemoryStick} name="Memória RAM" of={!lost && size(limit)} tone={alive && memory > limit * HIGH ? 'warn' : undefined} meter={lost ? undefined : [alive ? memory : 0, limit]}>{lost ? 'Sem resposta' : size(alive ? memory : 0)}</Stat>
    <Stat icon={HardDrive} name="Espaço em disco">{disk === undefined ? 'Medindo' : size(disk)}</Stat>
  </div>
}

function Stat({icon: Icon, name, of, tone, meter, act, children}: {icon: LucideIcon, name: string, of?: ReactNode, meter?: [part: number, whole: number], tone?: 'warn' | 'bad', act?: () => void, children: ReactNode}) {
  const all = <><span className={'glyph ' + (tone || '')}><Icon size={20} aria-hidden/></span><span><small>{name}</small><b>{children}{of && <span className="of"> / {of}</span>}</b>{meter && <Meter part={meter[0]} whole={meter[1]}/>}</span>{act && <Copy size={16} className="faint" aria-hidden/>}</>
  return act ? <button type="button" className="stat" title="Copiar" onClick={act}>{all}</button> : <div className="stat">{all}</div>
}

/** What it took from the machine in the last hour. */
function Charts({server: {id, limit}}: {server: Server}) {
  const {data} = useWatch('usage', {server: id}, 30_000), hour = data?.hour || [], most = Math.max(0, ...hour.map(one => one.processor)), top = Math.max(20, Math.ceil(most / 10) * 10)
  return <div className="charts">
    <Block title="Processador" note={hour.length ? `até ${decimal(most)}% em 1 hora` : 'a última hora'}><Trend label="Processador na última hora" readings={hour.map(one => ({at: one.at, value: one.processor}))} span={HOUR} step={MINUTE} top={top} say={value => decimal(value) + '%'}/></Block>
    <Block title="Memória RAM" note={`de ${size(limit)}, em 1 hora`}><Trend label="Memória RAM na última hora" readings={hour.map(one => ({at: one.at, value: one.memory}))} span={HOUR} step={MINUTE} top={limit} say={size}/></Block>
  </div>
}
