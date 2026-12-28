import {ChevronDown, type LucideIcon} from 'lucide-react'
import {useLayoutEffect, useRef, useState} from 'react'
import {useOutside} from '../ui/outside'

export type Tab = readonly [href: string, name: string, icon: LucideIcon]

/** The parts of what is open, in a second bar below the top one. Without room for all of them, it becomes a button with the open one and the list. */
export function SubNav({label, tabs, now}: {label: string, tabs: readonly Tab[], now: string}) {
  const bar = useRef<HTMLElement>(null), row = useRef<HTMLDivElement>(null), [tight, setTight] = useState(false), [open, setOpen] = useState(false), names = tabs.map(tab => tab[1]).join()
  useOutside(bar, open, () => setOpen(false))
  useLayoutEffect(() => {
    const measure = () => setTight(row.current!.scrollWidth > row.current!.clientWidth + 1), watcher = new ResizeObserver(measure)
    watcher.observe(row.current!)
    measure()
    return () => watcher.disconnect()
  }, [names])
  const opened = tabs.find(([href]) => href === now), Opened = opened?.[2]
  const links = tabs.map(([href, name, Icon]) => <a key={href} href={href} aria-current={href === now ? 'page' : undefined}><Icon size={17} aria-hidden/>{name}</a>)
  return <nav ref={bar} className={'subnav' + (tight ? ' folded' : '')} aria-label={label}><div>
    {/* stays in place even when it doesn't fit, to know when it fits again */}
    <div className="row" ref={row} inert={tight} aria-hidden={tight || undefined}>{links}</div>
    {tight && <button type="button" className="toggle" aria-expanded={open} onClick={() => setOpen(!open)}>{Opened && <Opened size={18} aria-hidden/>}<span>{opened?.[1] || label}</span><ChevronDown size={16} aria-hidden/></button>}
    {tight && open && <div className="list" onClick={() => setOpen(false)}>{links}</div>}
  </div></nav>
}
