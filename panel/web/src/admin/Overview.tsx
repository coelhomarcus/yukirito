import {CircleAlert} from 'lucide-react'
import {Link} from 'react-router'
import {serverPath} from '../address'
import type {Machine, Server} from '../api/types'
import {useWatch} from '../api/watch'
import {Mark} from '../marks/Mark'
import {isRunning, kindOf, status, useAddress, useServers} from '../state'
import {Block, Cell, Dot, Empty, Failed, Heading, Loading, Row, Table, Tag} from '../ui'
import {History} from '../servers/History'
import {Gauge, HOUR, Meter, MINUTE, Trend} from '../ui/Gauge'
import {LINK, NAME, SURFACE} from '../ui/looks'
import {percent, plural, size} from '../words'

/** With less than this free, it may already run out. */
export const TIGHT = .1

/** The machine at a glance, and who is on each port. */
export function Overview() {
  const {state, lost} = useServers(), {data: catalog} = useWatch('software', {}, 300_000), addressOf = useAddress()
  if (!state) return lost ? <Failed>Sem contato com o daemon.</Failed> : <Loading/>
  const servers = state.servers.toSorted((a, b) => a.port - b.port), down = state.servers.filter(one => status(one)[0] === 'fail')
  return <>
    <Heading title="Administração" about="A máquina inteira. O que é de um servidor só fica nele."/>
    {!lost && <Consumption machine={state.machine} memory={state.memory} servers={state.servers}/>}
    {!lost && down.length > 0 && <div className="mt-gap flex items-center gap-3 rounded-surface bg-red/12 px-pad py-3.5"><CircleAlert className="flex-none text-red" size={20} aria-hidden/><p>{plural(down.length, 'servidor precisa', 'servidores precisam')} de atenção: {down.map((one, i) => <span key={one.id}>{i > 0 && ', '}<Link className={LINK} to={serverPath(one.id)}>{one.name}</Link></span>)}.</p></div>}
    {!lost && <History className="mt-gap" top={state.machine.memory}/>}
    <Block className="mt-gap" title="Portas" note={catalog && `abertas para fora: ${catalog.ports}`} flush>{!servers.length ? <Empty>Nenhuma em uso.</Empty> : <Table names={['Porta', 'Servidor', 'Programa', 'Estado', 'Endereço']}>{servers.map(one => <Row key={one.id}>
      <Cell>{one.port}</Cell><Cell><span className="flex items-center gap-2.5"><Mark software={one.software} size={26}/><Link className={NAME} to={serverPath(one.id, 'configuracoes/endereco')}>{one.name}</Link></span></Cell><Cell>{kindOf(one)}</Cell><Cell><span className="flex items-center gap-2.5"><Dot mood={status(one)[0]}/>{status(one)[1]}</span></Cell><Cell>{one.internal ? <Tag>Só pelo proxy</Tag> : addressOf(one)}</Cell></Row>)}
      {servers.flatMap(one => (one.extra || []).map(({port, use}) => <Row key={port}><Cell>{port}</Cell><Cell><span className="flex items-center gap-2.5"><Mark software={one.software} size={26}/><Link className={NAME} to={serverPath(one.id, 'configuracoes/endereco')}>{one.name}</Link></span></Cell><Cell>{use || 'Porta extra'}</Cell><Cell><Tag>Extra</Tag></Cell><Cell>{addressOf({port})}</Cell></Row>))}</Table>}</Block>
  </>
}

/** A chart at the bottom of a number, with a little air above it. */
const UNDER = 'mt-auto mb-3 translate-y-3'
/** What the servers took from the machine in the last hour. */
function Consumption({machine, memory, servers}: {machine: Machine, memory: number, servers: Server[]}) {
  const {data} = useWatch('usage', {}, 30_000), hour = data?.points || [], busiest = Math.max(0, ...hour.map(one => one.processor)), up = servers.filter(isRunning)
  const {cores, processor, memory: all, free, disk, diskFree, room} = machine
  return <section className={SURFACE} aria-label="Consumo"><div className="grid grid-cols-4 gap-x-8 gap-y-5 max-md:grid-cols-2 max-md:gap-x-5 max-md:gap-y-5.5">
    <Gauge name="Servidores ligados" value={up.length} rest={`de ${servers.length}`} note={room !== undefined && `Ainda cabem ${size(room)} de RAM`}><Meter className="mt-auto h-1.5" part={up.length} whole={servers.length} label="Quantos estão ligados"/></Gauge>
    <Gauge name="Memória RAM usada" value={size(memory)} rest={all && `de ${size(all)}`} tone={all && free !== undefined && free < all * TIGHT ? 'bad' : undefined} note={free !== undefined ? `${size(free)} de RAM livres na máquina` : 'Todos os servidores juntos'}>
      {all && <Trend className={UNDER} label="Memória RAM na última hora" readings={hour.map(one => ({at: one.at, value: one.memory}))} span={HOUR} step={MINUTE} top={all} say={size}/>}</Gauge>
    <Gauge name="Uso do processador" value={processor === undefined ? 'Medindo' : Math.round(processor) + '%'} rest={processor !== undefined && `de ${plural(cores, 'núcleo', 'núcleos')}`} note={hour.length > 1 ? `Até ${Math.round(busiest)}% em 1 hora` : 'A última hora, minuto a minuto'}>
      <Trend className={UNDER} label="Processador na última hora" readings={hour.map(one => ({at: one.at, value: one.processor}))} span={HOUR} step={MINUTE} top={100} say={value => Math.round(value) + '%'}/></Gauge>
    {disk !== undefined && diskFree !== undefined && <Gauge name="Espaço em disco" value={size(diskFree)} rest="livres" tone={diskFree < disk * TIGHT ? 'bad' : undefined} note={`${percent(disk - diskFree, disk)} usado de ${size(disk)}`}><Meter className="mt-auto h-1.5" part={disk - diskFree} whole={disk} label="Quanto do disco está usado"/></Gauge>}
  </div></section>
}
