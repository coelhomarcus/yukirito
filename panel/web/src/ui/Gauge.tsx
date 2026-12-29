import {useState, type PointerEvent, type ReactNode} from 'react'
import {clock} from '../words'
import {cx} from './looks'

/** A measure: the big number, what it is of and, below, what helps to understand it. @param rest what comes after the number, smaller */
export const Gauge = ({name, value, rest, note, tone, children}: {name: string, value: ReactNode, rest?: ReactNode, note?: ReactNode, tone?: 'good' | 'bad', children?: ReactNode}) =>
  <div className="flex min-w-0 flex-col"><h3 className="text-md font-normal tracking-normal text-soft">{name}</h3><p className="mt-0.5 text-soft wrap-anywhere"><strong className={cx('inline-block text-[28px] leading-[1.2] tracking-[-.035em] first-letter:uppercase max-md:text-2xl', tone === 'good' ? 'text-green' : tone === 'bad' ? 'text-red' : 'text-ink')}>{value}</strong>{rest && <> {rest}</>}</p>{note && <p className="text-md text-faint">{note}</p>}{children}</div>

/** How much of a whole is already done. Without the whole, a part goes back and forth: it moves, but nobody knows how much is left. */
export const Meter = ({part = 0, whole, label, className = 'h-1.5'}: {part?: number, whole?: number, label?: string, className?: string}) =>
  <i className={cx('block w-full overflow-hidden rounded-full bg-raised', className)} role={label && 'img'} aria-label={label}><i className={cx('block h-full rounded-full bg-data', whole === undefined ? 'w-[28%] animate-roam' : 'transition-[width] duration-600 ease-linear')} style={whole === undefined ? undefined : {width: Math.min(100, whole ? part / whole * 100 : 0) + '%'}}/></i>

export const HOUR = 3_600_000, MINUTE = 60_000
export interface Reading { at: number, value: number }

/**
 * How a number went until now, always from zero to the most it can be. What wasn't measured is hatched.
 * @param span how much time is shown
 * @param step how often it is measured
 * @param when the time of a measure, in words
 */
export function Trend({readings, span, step, top, say, when = at => 'às ' + clock(at), label, className}: {className?: string, readings: Reading[], span: number, step: number, top: number, say: (value: number) => string, when?: (at: number) => string, label: string}) {
  const now = Date.now(), all = readings.filter(one => one.at > now - span), last = all.at(-1), [over, setOver] = useState<number>()
  //the last measure counts until the next one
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
  return <div className={cx('relative h-11 touch-pan-y border-b border-lit', className)} role="img" aria-label={label} onPointerMove={move} onPointerLeave={() => setOver(undefined)}>
    <i className="hatch absolute inset-y-0 left-0 opacity-55" style={{width: (all[0] ? Math.max(0, x(all[0].at)) : 100) + '%'}}/>
    <svg className="absolute inset-0 size-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>{parts.map(part => {
      const line = part.map(one => `${x(one.at).toFixed(2)},${y(one.value).toFixed(2)}`).join(' ')
      return <g key={part[0]!.at}><polygon className="fill-data/16" points={`${x(part[0]!.at)},100 ${line} ${x(part.at(-1)!.at)},100`}/><polyline className="fill-none stroke-data stroke-2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" points={line}/></g>
    })}</svg>
    {near && <><i className="absolute inset-y-0 w-px bg-soft" style={{left: x(near.at) + '%'}}><i className="absolute -left-1 -mt-1 size-[9px] rounded-full bg-ink" style={{top: y(near.value) + '%'}}/></i><span className="pointer-events-none absolute bottom-[calc(100%+6px)] z-1 rounded-[10px] bg-float px-2.5 py-1 text-sm whitespace-nowrap text-soft shadow-tip" style={{left: x(near.at) + '%', translate: -x(near.at) + '%'}}><b className="text-ink">{say(near.value)}</b> {when(near.at)}</span></>}
  </div>
}
