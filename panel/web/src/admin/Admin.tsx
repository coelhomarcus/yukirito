import {Bell, ChevronDown, FolderGit2, History, LayoutDashboard, Menu, type LucideIcon} from 'lucide-react'
import {useRef, useState, type ReactNode} from 'react'
import {Link, Navigate, Route, Routes, useLocation} from 'react-router'
import {ADMIN} from '../address'
import {GitHubPage} from '../github/GitHubPage'
import {Log} from '../log/Log'
import {Safe} from '../shell/Safe'
import {Heading} from '../ui'
import {cx} from '../ui/looks'
import {useOutside} from '../ui/outside'
import {NoticesPage} from './Notices'
import {Overview} from './Overview'

interface Part { path: string, name: string, icon: LucideIcon, page: ReactNode }

/** What isn't of a single server, in the order of the menu. */
const PARTS: Part[] = [
  {path: '', name: 'Visão geral', icon: LayoutDashboard, page: <Overview/>},
  {path: 'github', name: 'GitHub', icon: FolderGit2, page: <GitHubPage/>},
  {path: 'avisos', name: 'Avisos', icon: Bell, page: <NoticesPage/>},
  {path: 'atividade', name: 'Atividade', icon: History, page: <><Heading title="Atividade" about="Quem fez o quê no painel."/><Log/></>}
]
const to = ({path}: Part) => ADMIN + (path && '/' + path)

/** The menu on one side and the open part on the other. With little room, the menu opens from a button. */
export function Admin() {
  const {pathname} = useLocation(), part = PARTS.find(one => to(one) === pathname) || PARTS[0]!, [open, setOpen] = useState(false), box = useRef<HTMLElement>(null)
  useOutside(box, open, () => setOpen(false))
  return <div className="frame grid grid-cols-[240px_minmax(0,1fr)] items-start gap-8 max-lg:grid-cols-1 max-lg:gap-0">
    <aside className="sticky top-0 max-h-dvh overflow-y-auto py-6 [scrollbar-width:none] max-lg:relative max-lg:z-9 max-lg:max-h-none max-lg:overflow-visible max-lg:pt-4 max-lg:pb-0" ref={box}>
      <button type="button" className="hidden min-h-11.5 w-full items-center gap-3 rounded-field bg-card px-4 text-left font-medium max-lg:flex [&>svg]:text-faint" aria-expanded={open} aria-controls="admin-menu" onClick={() => setOpen(!open)}><Menu size={18} aria-hidden/><span className="flex-1">{part.name}</span><ChevronDown className={cx('transition-[rotate] duration-200 ease-soft', open && 'rotate-180')} size={16} aria-hidden/></button>
      <nav id="admin-menu" className={cx('grid gap-0.5 max-lg:absolute max-lg:inset-x-0 max-lg:top-[calc(100%+6px)] max-lg:origin-top max-lg:animate-pop max-lg:rounded-menu max-lg:bg-float max-lg:p-1.5 max-lg:shadow-menu', !open && 'max-lg:hidden')} aria-label="Administração" onClick={() => setOpen(false)}>
        {PARTS.map(one => <Link key={one.path} className="flex min-h-10 items-center gap-3 rounded-[14px] px-3.5 font-medium text-soft transition-colors hover:bg-card hover:text-ink focus-visible:-outline-offset-2 aria-[current]:bg-raised aria-[current]:text-ink max-lg:min-h-11 max-lg:rounded-field" to={to(one)} aria-current={one === part ? 'page' : undefined}><one.icon className="flex-none" size={18} aria-hidden/>{one.name}</Link>)}
      </nav>
    </aside>
    <main className="@container min-w-0 pt-6 pb-8 max-lg:pt-5 max-md:pt-4.5 max-md:pb-7"><Safe key={part.path} at={pathname}><Routes>
      {PARTS.map(({path, page}) => <Route key={path} path={path} element={page}/>)}
      <Route path="*" element={<Navigate to={ADMIN} replace/>}/>
    </Routes></Safe></main>
  </div>
}
