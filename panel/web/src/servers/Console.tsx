import {CircleAlert, Clock, Copy, Cpu, EthernetPort, HardDrive, MemoryStick, Power, RefreshCw, RotateCw, Skull, Square, type LucideIcon} from 'lucide-react'
import type {ReactNode} from 'react'
import {HOUR, MINUTE} from '../admin/Overview'
import {api} from '../api/client'
import type {Server} from '../api/types'
import {useWatch} from '../api/watch'
import {addressOf, isReady, isRunning, kindOf, status} from '../state'
import {Block, Button, copy, Dot} from '../ui'
import {Trend} from '../ui/Gauge'
import {decimal, duration, size} from '../words'
import {act, useBusy, type Verb} from './actions'
import {Terminal} from './Terminal'

/** Perto do limite: já pode faltar. */
const HIGH = .9

/** O console no meio, os botões em cima, os números de um lado e como eles andaram embaixo. */
export function ConsolePage({server}: {server: Server}) {
  const {id, name, state, install, error, problem} = server, [busy, work] = useBusy(), off = !isRunning(server), ready = isReady(server), press = (action: Verb) => () => work(() => act(server, action))
  return <>
    <header className="server-head">
      <div><h1>{name}</h1><p><Dot mood={status(server)[0]}/>{kindOf(server)}, {status(server)[1].toLowerCase()}</p></div>
      <div className="power"><Button look={off && ready ? 'go' : undefined} icon={Power} disabled={busy || !off || !ready} onClick={press('start')}>Ligar</Button>
        <Button icon={RotateCw} disabled={busy || state !== 'ON' || !ready} onClick={press('restart')}>Reiniciar</Button>
        {state === 'STOPPING' ? <Button look="risky" icon={Skull} disabled={busy} title="Encerrar à força" onClick={press('kill')}>Encerrar</Button> : <Button look="risky" icon={Square} disabled={busy || off || state === 'LOST'} onClick={press('stop')}>Desligar</Button>}</div>
    </header>
    {install === 'FAILED' ? <div className="note bad"><CircleAlert size={20} aria-hidden/><p>Não instalou: {error}</p><Button icon={RefreshCw} disabled={busy} onClick={() => work(() => api('reinstall', {server: id}))}>Tentar de novo</Button></div>
      : problem && state === 'OFF' && <div className="note bad" role="status"><CircleAlert size={20} aria-hidden/><p>{problem}</p></div>}
    <div className="console"><Terminal server={server}/><Stats server={server}/></div>
    <Charts server={server}/>
  </>
}

/** Os números de agora, um embaixo do outro. */
function Stats({server}: {server: Server}) {
  const {state, seconds, processor, memory, limit, disk, crashes} = server, on = state === 'ON', alive = on || state === 'STARTING' || state === 'STOPPING', address = addressOf(server)
  return <div className="stats">
    <Stat icon={EthernetPort} name="Endereço" act={() => copy(address, 'Endereço copiado.')}>{address}</Stat>
    <Stat icon={Clock} name={on && crashes ? `Ligado há, caiu ${crashes}×` : 'Ligado há'} tone={on && crashes ? 'warn' : undefined}>{on ? duration(seconds) : status(server)[1]}</Stat>
    <Stat icon={Cpu} name="Processador" tone={alive && (processor || 0) > HIGH * 100 ? 'bad' : undefined}>{alive ? processor === undefined ? 'Medindo' : decimal(processor) + '%' : 'Desligado'}</Stat>
    <Stat icon={MemoryStick} name="Memória" of={alive && size(limit)} tone={alive && memory > limit * HIGH ? 'warn' : undefined}>{alive ? size(memory) : 'Desligado'}</Stat>
    <Stat icon={HardDrive} name="Disco">{disk === undefined ? 'Medindo' : size(disk)}</Stat>
  </div>
}

function Stat({icon: Icon, name, of, tone, act, children}: {icon: LucideIcon, name: string, of?: ReactNode, tone?: 'warn' | 'bad', act?: () => void, children: ReactNode}) {
  const all = <><span className={'glyph ' + (tone || '')}><Icon size={20} aria-hidden/></span><span><small>{name}</small><b>{children}{of && <i> / {of}</i>}</b></span>{act && <Copy size={16} className="faint" aria-hidden/>}</>
  return act ? <button type="button" className="stat" title="Copiar" onClick={act}>{all}</button> : <div className="stat">{all}</div>
}

/** O que ele tomou da máquina na última hora. */
function Charts({server: {id, limit}}: {server: Server}) {
  const {data} = useWatch('usage', {server: id}, 30_000), hour = data?.hour || [], most = Math.max(0, ...hour.map(one => one.processor)), top = Math.max(20, Math.ceil(most / 10) * 10)
  return <div className="charts">
    <Block title="Processador" note={hour.length ? `até ${decimal(most)}% em 1 hora` : 'a última hora'}><Trend label="Processador na última hora" readings={hour.map(one => ({at: one.at, value: one.processor}))} span={HOUR} step={MINUTE} top={top} say={value => decimal(value) + '%'}/></Block>
    <Block title="Memória" note={`de ${size(limit)}, em 1 hora`}><Trend label="Memória na última hora" readings={hour.map(one => ({at: one.at, value: one.memory}))} span={HOUR} step={MINUTE} top={limit} say={size}/></Block>
  </div>
}
