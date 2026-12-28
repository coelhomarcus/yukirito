import {CircleAlert} from 'lucide-react'
import {link} from '../address'
import type {Machine, Server} from '../api/types'
import {useWatch} from '../api/watch'
import {Mark} from '../marks/Mark'
import {isRunning, kindOf, status, useAddress, useServers} from '../state'
import {Block, Dot, Empty, Failed, Heading, Loading, Tag} from '../ui'
import {Gauge, Meter, Trend} from '../ui/Gauge'
import {percent, plural, size} from '../words'
import './admin.css'

export const HOUR = 3_600_000, MINUTE = 60_000
/** With less than this free, it may already run out. */
const TIGHT = .1

/** The machine at a glance, and who is on each port. */
export function Overview() {
  const {state, lost} = useServers(), {data: catalog} = useWatch('software', {}, 300_000), addressOf = useAddress()
  if (!state) return lost ? <Failed>Sem contato com o daemon.</Failed> : <Loading/>
  const servers = state.servers.toSorted((a, b) => a.port - b.port), down = state.servers.filter(one => status(one)[0] === 'fail')
  return <>
    <Heading title="Administração" about="A máquina inteira. O que é de um servidor só fica nele."/>
    {!lost && <Consumption machine={state.machine} memory={state.memory} servers={state.servers}/>}
    {!lost && down.length > 0 && <div className="standing late"><CircleAlert size={20} aria-hidden/><p>{plural(down.length, 'servidor precisa', 'servidores precisam')} de atenção: {down.map((one, i) => <span key={one.id}>{i > 0 && ', '}<a className="link" href={link('servidor', one.id)}>{one.name}</a></span>)}.</p></div>}
    <Block className="ports" title="Portas" note={catalog && `abertas para fora: ${catalog.ports}`} flush>{!servers.length ? <Empty>Nenhuma em uso.</Empty> : <table className="tight"><thead><tr><th>Porta</th><th>Servidor</th><th>Programa</th><th>Estado</th><th>Endereço</th></tr></thead><tbody>{servers.map(one => <tr key={one.id}>
      <td>{one.port}</td><td><span className="named"><Mark software={one.software} size={26}/><a href={link('servidor', one.id + '/rede')}>{one.name}</a></span></td><td>{kindOf(one)}</td><td><span className="named"><Dot mood={status(one)[0]}/>{status(one)[1]}</span></td><td>{one.internal ? <Tag>Só pelo proxy</Tag> : addressOf(one)}</td></tr>)}</tbody></table>}</Block>
  </>
}

/** What the servers took from the machine in the last hour. */
function Consumption({machine, memory, servers}: {machine: Machine, memory: number, servers: Server[]}) {
  const {data} = useWatch('usage', {}, 30_000), hour = data?.hour || [], busiest = Math.max(0, ...hour.map(one => one.processor)), up = servers.filter(isRunning)
  const {cores, processor, memory: all, free, disk, diskFree, room} = machine
  return <section className="block usage" aria-label="Consumo"><div className="gauges">
    <Gauge name="Servidores no ar" value={up.length} rest={`de ${servers.length}`} note={room !== undefined && `Ainda cabem ${size(room)} de RAM`}><Meter part={up.length} whole={servers.length} label="Quantos estão no ar"/></Gauge>
    <Gauge name="Memória RAM usada" value={size(memory)} rest={all && `de ${size(all)}`} tone={all && free !== undefined && free < all * TIGHT ? 'bad' : undefined} note={free !== undefined ? `${size(free)} de RAM livres na máquina` : 'Todos os servidores juntos'}>
      {all && <Trend label="Memória RAM na última hora" readings={hour.map(one => ({at: one.at, value: one.memory}))} span={HOUR} step={MINUTE} top={all} say={size}/>}</Gauge>
    <Gauge name="Uso do processador" value={processor === undefined ? 'Medindo' : Math.round(processor) + '%'} rest={processor !== undefined && `de ${plural(cores, 'núcleo', 'núcleos')}`} note={hour.length > 1 ? `Até ${Math.round(busiest)}% em 1 hora` : 'A última hora, minuto a minuto'}>
      <Trend label="Processador na última hora" readings={hour.map(one => ({at: one.at, value: one.processor}))} span={HOUR} step={MINUTE} top={100} say={value => Math.round(value) + '%'}/></Gauge>
    {disk !== undefined && diskFree !== undefined && <Gauge name="Espaço em disco" value={size(diskFree)} rest="livres" tone={diskFree < disk * TIGHT ? 'bad' : undefined} note={`${percent(disk - diskFree, disk)} usado de ${size(disk)}`}><Meter part={disk - diskFree} whole={disk} label="Quanto do disco está usado"/></Gauge>}
  </div></section>
}
