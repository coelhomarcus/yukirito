import type {LucideIcon} from 'lucide-react'
import type {ReactNode} from 'react'
import {Link} from 'react-router'

/** One of the parts of a page, in the menu on its side: its name, and a line that says what is in it. */
export const SideLink = ({to, icon: Icon, name, line, count, current}: {to: string, icon: LucideIcon, name: string, line: ReactNode, count?: number, current: boolean}) =>
  <Link to={to} aria-current={current ? 'page' : undefined} className="group flex items-center gap-3.5 rounded-field px-3.5 py-2.5 transition-colors hover:bg-card focus-visible:-outline-offset-2 aria-[current]:bg-raised max-lg:hover:bg-raised"><Icon className="flex-none text-faint group-aria-[current]:text-pink" size={19} aria-hidden/>
    <span className="min-w-0 flex-1"><b className="block leading-tight text-soft transition-colors group-hover:text-ink group-aria-[current]:text-ink">{name}</b><small className="mt-0.5 block text-sm leading-[1.3] text-faint">{line}</small></span>{count !== undefined && <span className="text-md text-faint tabular-nums">{count}</span>}</Link>
