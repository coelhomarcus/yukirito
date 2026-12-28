import {ChevronDown, LayoutDashboard, Menu, ScrollText, type LucideIcon} from 'lucide-react'
import {useRef, useState, type ReactNode} from 'react'
import {link} from '../address'
import {Log} from '../log/Log'
import {Safe} from '../shell/Safe'
import {Heading} from '../ui'
import {useOutside} from '../ui/outside'
import {Overview} from './Overview'

interface Part { path: string, name: string, icon: LucideIcon, show: () => ReactNode }

/** O que não é de um servidor só, na ordem do menu. */
const PARTS: Part[] = [
  {path: '', name: 'Visão geral', icon: LayoutDashboard, show: () => <Overview/>},
  {path: 'atividade', name: 'Atividade', icon: ScrollText, show: () => <><Heading title="Atividade" about="Quem fez o quê no painel."/><Log/></>}
]

/** O menu de um lado e a parte aberta do outro. */
export function Admin({path}: {path: string}) {
  const part = PARTS.find(one => one.path === path) || PARTS[0]!, [open, setOpen] = useState(false), box = useRef<HTMLElement>(null)
  useOutside(box, open, () => setOpen(false))
  return <div className="admin">
    <aside ref={box}>
      <button type="button" aria-expanded={open} aria-controls="admin-menu" onClick={() => setOpen(!open)}><Menu size={18} aria-hidden/><span>{part.name}</span><ChevronDown size={16} aria-hidden/></button>
      <nav id="admin-menu" className={open ? 'open' : ''} aria-label="Administração" onClick={() => setOpen(false)}>
        {PARTS.map(one => <a key={one.path} href={link('admin', one.path)} aria-current={one === part ? 'page' : undefined}><one.icon size={18} aria-hidden/><span>{one.name}</span></a>)}
      </nav>
    </aside>
    <main><Safe key={part.path} at={path}>{part.show()}</Safe></main>
  </div>
}
