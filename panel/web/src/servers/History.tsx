import {useState} from 'react'
import type {Server} from '../api/types'
import {useWatch} from '../api/watch'
import {Block, Choices, Empty, Loading, Modal} from '../ui'
import {HOUR, MINUTE, Trend} from '../ui/Gauge'
import {decimal, moment, plural, size} from '../words'

const DAY = 24 * HOUR
type Span = 'hour' | 'day' | 'week'
const SPANS: Record<Span, {name: string, span: number, step: number}> = {hour: {name: '1 hora', span: HOUR, step: MINUTE}, day: {name: '24 horas', span: DAY, step: 10 * MINUTE}, week: {name: '7 dias', span: 7 * DAY, step: 10 * MINUTE}}

const people = (value: number) => plural(value, 'jogador', 'jogadores'), percent = (value: number) => decimal(value) + '%', pace = (value: number) => decimal(value) + ' TPS'

/** How the memory, the processor, the pace of the game and the players went. @param server its id, or none for all of them together @param top how much memory there is, in MB @param proxy one, which nobody plays on */
function Charts({server, top, proxy, span}: {server?: string, top?: number, proxy?: boolean, span: Span}) {
  const {step, span: long, name} = SPANS[span], {data} = useWatch('usage', {...server && {server}, ...span !== 'hour' && {week: true as const}}, span === 'hour' ? 30_000 : 120_000)
  if (!data) return <Loading/>
  const points = data.points.filter(one => one.at > Date.now() - long), when = span === 'hour' ? undefined : (at: number) => moment(at)
  if (!points.length) return <Empty>{server ? 'Ficou desligado este tempo todo.' : 'Nenhum servidor ligado neste tempo.'}</Empty>
  const memory = points.map(one => ({at: one.at, value: one.memory})), processor = points.map(one => ({at: one.at, value: one.processor})), players = points.flatMap(one => one.players === undefined ? [] : [{at: one.at, value: one.players}]), ticks = points.flatMap(one => one.tps === undefined ? [] : [{at: one.at, value: one.tps}])
  const most = (all: {value: number}[]) => all.reduce((most, one) => Math.max(most, one.value), 0)
  const charts = [['Memória RAM', memory, top || most(memory), size], ['Processador', processor, Math.max(20, Math.ceil(most(processor) / 10) * 10), percent], ...server && ticks.length ? [['Ritmo do jogo (TPS)', ticks, 20, pace]] : [], ...proxy ? [] : [['Jogadores', players, Math.max(5, most(players)), people]]] as [string, typeof memory, number, (value: number) => string][]
  return <div className="grid grid-cols-1 gap-7 pt-1">{charts.map(([title, readings, top, say]) => <section key={title} aria-label={title}>
    <header className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4"><h3 className="text-ink">{title}</h3><p className="text-md text-faint tabular-nums">{readings.length ? readings === ticks ? <>Pior: <b className="font-medium text-soft">{pace(Math.min(...ticks.map(one => one.value)))}</b>, de 20 sem lag</> : <>Pico: <b className="font-medium text-soft">{say(most(readings))}</b></> : 'Ninguém contou ainda'}</p></header>
    <Trend className="h-24" label={`${title} em ${name}`} readings={readings} span={long} step={step} top={top} say={say} when={when}/>
    <p className="mt-1.5 flex justify-between text-sm text-faint"><span>Há {name}</span><span>Agora</span></p></section>)}</div>
}

const Spans = ({value, change}: {value: Span, change: (span: Span) => void}) => <Choices label="Quanto tempo" options={(Object.keys(SPANS) as Span[]).map(key => [key, SPANS[key].name] as const)} value={value} change={change}/>

/** Of the whole machine. */
export function History({top, className}: {top?: number, className?: string}) {
  const [span, setSpan] = useState<Span>('day')
  return <Block className={className} title="Histórico" note="todos os servidores juntos" aside={<Spans value={span} change={setSpan}/>}><Charts top={top} span={span}/></Block>
}

/** Of a server, in a window above its console. */
export function HistoryWindow({server: {id, name, limit, proxy}, close}: {server: Server, close: () => void}) {
  const [span, setSpan] = useState<Span>('day')
  return <Modal size="large" title={'Histórico de ' + name} close={close}><div className="mb-6"><Spans value={span} change={setSpan}/></div><Charts server={id} top={limit} proxy={proxy} span={span}/></Modal>
}
