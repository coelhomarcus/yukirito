import {ChevronDown, type LucideIcon} from 'lucide-react'
import {useLayoutEffect, useRef, useState} from 'react'
import {Link} from 'react-router'
import {cx, MENU} from '../ui/looks'
import {useOutside} from '../ui/outside'

export type Tab = readonly [to: string, name: string, icon: LucideIcon]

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
  const opened = tabs.find(([to]) => to === now), Opened = opened?.[2]
  const links = (look: string, icon = '') => tabs.map(([to, name, Icon]) => <Link key={to} className={cx('group flex items-center gap-2 font-medium whitespace-nowrap text-soft transition-colors hover:text-ink focus-visible:-outline-offset-2 aria-[current]:bg-raised aria-[current]:text-ink', look)} to={to} aria-current={to === now ? 'page' : undefined}>
    <Icon className={cx('flex-none text-faint transition-colors group-aria-[current]:text-pink', icon)} size={17} aria-hidden/>{name}</Link>)
  return <nav ref={bar} className="bg-card shadow-[inset_0_1px_var(--color-line)]" aria-label={label}><div className="frame relative">
    {/* stays in place even when it doesn't fit, to know when it fits again. The icons leave before that */}
    <div className={cx('flex gap-0.5 overflow-hidden py-[7px]', tight ? 'invisible absolute inset-0' : '-ml-[11px]')} ref={row} inert={tight} aria-hidden={tight || undefined}>{links('h-9 rounded-[13px] px-[11px] hover:bg-white/5', 'max-xl:hidden')}</div>
    {tight && <button type="button" className="flex h-12 w-full items-center gap-3 text-left font-medium [&>svg]:text-faint" aria-expanded={open} onClick={() => setOpen(!open)}>{Opened && <Opened size={18} aria-hidden/>}<span className="flex-1">{opened?.[1] || label}</span><ChevronDown className={cx('transition-[rotate] duration-200 ease-soft', open && 'rotate-180')} size={16} aria-hidden/></button>}
    {tight && open && <div className={cx(MENU, 'absolute inset-x-0 top-[calc(100%+6px)] z-9 origin-top')} onClick={() => setOpen(false)}>{links('min-h-11 rounded-field px-3.5')}</div>}
  </div></nav>
}
