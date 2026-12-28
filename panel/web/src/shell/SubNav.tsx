import {ChevronDown, Menu} from 'lucide-react'
import {useLayoutEffect, useRef, useState} from 'react'
import {useOutside} from '../ui/outside'

export type Tab = readonly [href: string, name: string, count?: number]

/** As partes do que está aberto, numa segunda barra embaixo da do topo. Sem espaço para todas, vira um botão com a aberta e a lista. */
export function SubNav({label, tabs, now}: {label: string, tabs: readonly Tab[], now: string}) {
  const bar = useRef<HTMLElement>(null), row = useRef<HTMLDivElement>(null), [tight, setTight] = useState(false), [open, setOpen] = useState(false), names = tabs.map(tab => tab[1]).join()
  useOutside(bar, open, () => setOpen(false))
  useLayoutEffect(() => {
    const measure = () => setTight(row.current!.scrollWidth > row.current!.clientWidth + 1), watcher = new ResizeObserver(measure)
    watcher.observe(row.current!)
    measure()
    return () => watcher.disconnect()
  }, [names])
  const links = tabs.map(([href, name, count]) => <a key={href} href={href} aria-current={href === now ? 'page' : undefined}>{name}{!!count && <b>{count}</b>}</a>)
  return <nav ref={bar} className={'subnav' + (tight ? ' folded' : '')} aria-label={label}><div>
    {/* fica no lugar mesmo sem caber, para saber quando volta a caber */}
    <div className="row" ref={row} inert={tight} aria-hidden={tight || undefined}>{links}</div>
    {tight && <button type="button" className="toggle" aria-expanded={open} onClick={() => setOpen(!open)}><Menu size={18} aria-hidden/><span>{tabs.find(([href]) => href === now)?.[1] || label}</span><ChevronDown size={16} aria-hidden/></button>}
    {tight && open && <div className="list" onClick={() => setOpen(false)}>{links}</div>}
  </div></nav>
}
