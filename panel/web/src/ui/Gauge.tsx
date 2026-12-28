import {useState, type PointerEvent, type ReactNode} from 'react'
import {clock} from '../words'

/** Uma medida: o número grande, do que ele é e, embaixo, o que ajuda a entender. @param rest o que vem depois do número, menor */
export const Gauge = ({name, value, rest, note, tone, children}: {name: string, value: ReactNode, rest?: ReactNode, note?: ReactNode, tone?: 'good' | 'bad', children?: ReactNode}) =>
  <div className="gauge"><h3>{name}</h3><p className="value"><strong className={tone}>{value}</strong>{rest && <> {rest}</>}</p>{note && <p className="tell">{note}</p>}{children}</div>

/** Quanto de um todo já foi. Sem o todo, uma parte vai e volta: anda, mas não se sabe quanto falta. */
export const Meter = ({part = 0, whole, label}: {part?: number, whole?: number, label?: string}) =>
  <i className={'meter' + (whole === undefined ? ' moving' : '')} role={label && 'img'} aria-label={label}><i style={whole === undefined ? undefined : {width: Math.min(100, whole ? part / whole * 100 : 0) + '%'}}/></i>

export interface Reading { at: number, value: number }

/**
 * Como um número andou até agora, sempre do zero ao máximo que ele pode ter. O que não foi medido fica riscado.
 * @param span quanto tempo aparece
 * @param step de quanto em quanto tempo se mede
 */
export function Trend({readings, span, step, top, say, label}: {readings: Reading[], span: number, step: number, top: number, say: (value: number) => string, label: string}) {
  const now = Date.now(), all = readings.filter(one => one.at > now - span), last = all.at(-1), [over, setOver] = useState<number>()
  //a última medida vale até a próxima
  if (last && now - last.at < 3 * step) all.push({at: now, value: last.value})
  const x = (at: number) => 100 - (now - at) / span * 100, y = (value: number) => 100 - Math.min(1, value / (top || 1)) * 100, near = over === undefined ? undefined : all[over]
  const parts = all.reduce<Reading[][]>((parts, one, i) => {
    if (i && one.at - all[i - 1]!.at < 3 * step) parts.at(-1)!.push(one)
    else parts.push([one])
    return parts
  }, [])
  function move(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect(), at = now - span * (1 - (event.clientX - box.left) / box.width)
    setOver(all.reduce((best, one, i) => Math.abs(one.at - at) < Math.abs(all[best]!.at - at) ? i : best, 0))
  }
  return <div className="trend" role="img" aria-label={label} onPointerMove={move} onPointerLeave={() => setOver(undefined)}>
    <i className="unknown" style={{width: (all[0] ? Math.max(0, x(all[0].at)) : 100) + '%'}}/>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>{parts.map(part => {
      const line = part.map(one => `${x(one.at).toFixed(2)},${y(one.value).toFixed(2)}`).join(' ')
      return <g key={part[0]!.at}><polygon points={`${x(part[0]!.at)},100 ${line} ${x(part.at(-1)!.at)},100`}/><polyline points={line}/></g>
    })}</svg>
    {near && <><i className="here" style={{left: x(near.at) + '%'}}><i style={{top: y(near.value) + '%'}}/></i><span style={{left: x(near.at) + '%', translate: -x(near.at) + '%'}}><b>{say(near.value)}</b> às {clock(near.at)}</span></>}
  </div>
}
