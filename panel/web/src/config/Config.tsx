import {ChevronDown} from 'lucide-react'
import {useRef, useState, type ReactNode} from 'react'
import {Link, Navigate, Route, Routes, useNavigate, useParams} from 'react-router'
import {serverPath} from '../address'
import type {Server} from '../api/types'
import {Log} from '../log/Log'
import {findParts, partsOf, type Part, type PartPath} from '../servers/tabs'
import {Safe} from '../shell/Safe'
import {SearchBox} from '../ui'
import {cx} from '../ui/looks'
import {useOutside} from '../ui/outside'
import {AddressPage} from './Address'
import {GamePage} from './Game'
import {GeneralPage} from './General'
import {MemoryPage} from './Memory'
import {MessagePage} from './Message'
import {ProgramPage} from './Program'

const PAGES: Record<PartPath, (server: Server) => ReactNode> = {
  '': server => <GeneralPage server={server}/>, jogo: server => <GamePage server={server}/>, mensagem: server => <MessagePage server={server}/>, memoria: server => <MemoryPage server={server}/>,
  programa: server => <ProgramPage server={server}/>, endereco: server => <AddressPage server={server}/>, atividade: server => <Log server={server.id}/>
}

/** Everything that is configured in a server, in a single place: the menu with its search on one side and the open part on the other. */
export function Config({server}: {server: Server}) {
  const {'*': open = ''} = useParams(), parts = partsOf(server), part = parts.find(one => one.path === open)
  return <div className="grid grid-cols-[270px_minmax(0,1fr)] items-start gap-8 max-lg:grid-cols-1 max-lg:gap-gap">
    <Menu server={server} parts={parts} part={part}/>
    <Safe key={open} at={open}><Routes>
      {parts.map(({path}) => <Route key={path} path={path} element={<div className="grid min-w-0 grid-cols-1 gap-gap">{PAGES[path](server)}</div>}/>)}
      <Route path="*" element={<Navigate to={serverPath(server.id, 'configuracoes')} replace/>}/>
    </Routes></Safe></div>
}

/** With little room, only the search and the open part stay, and the others open from it. */
function Menu({server, parts, part}: {server: Server, parts: readonly Part[], part?: Part}) {
  const navigate = useNavigate(), [search, find] = useState(''), [open, setOpen] = useState(false), box = useRef<HTMLElement>(null), found = findParts(parts, search), to = (one: Part) => serverPath(server.id, 'configuracoes' + (one.path && '/' + one.path))
  useOutside(box, open, () => setOpen(false))
  const Icon = part?.icon
  return <nav ref={box} className="sticky top-6 max-lg:relative max-lg:top-0 max-lg:z-9" aria-label="Configurações">
    <SearchBox label="Procurar uma configuração" value="" find={text => { find(text); setOpen(!!text) }} onKeyDown={event => {
      if (event.key !== 'Enter' || !found[0]) return
      setOpen(false)
      navigate(to(found[0].part))
    }}/>
    <button type="button" className="mt-2.5 hidden min-h-12 w-full items-center gap-3 rounded-field bg-card px-4 text-left font-medium max-lg:flex" aria-expanded={open} aria-controls="config-menu" onClick={() => setOpen(!open)}>{Icon && <Icon className="text-pink" size={18} aria-hidden/>}<span className="flex-1">{part?.name}</span><ChevronDown className={cx('text-faint transition-[rotate] duration-200 ease-soft', open && 'rotate-180')} size={16} aria-hidden/></button>
    <div id="config-menu" className={cx('mt-3 grid gap-0.5 max-lg:absolute max-lg:inset-x-0 max-lg:top-full max-lg:mt-1.5 max-lg:origin-top max-lg:animate-pop max-lg:rounded-menu max-lg:bg-float max-lg:p-1.5 max-lg:shadow-menu', !open && 'max-lg:hidden')} onClick={() => setOpen(false)}>
      {found.map(({part: one, line}) => <Link key={one.path} to={to(one)} aria-current={one === part ? 'page' : undefined} className="group flex items-center gap-3.5 rounded-field px-3.5 py-2.5 transition-colors hover:bg-card focus-visible:-outline-offset-2 aria-[current]:bg-raised max-lg:hover:bg-raised"><one.icon className="flex-none text-faint group-aria-[current]:text-pink" size={19} aria-hidden/>
        <span className="min-w-0"><b className="block leading-tight text-soft transition-colors group-hover:text-ink group-aria-[current]:text-ink">{one.name}</b><small className="mt-0.5 block text-sm leading-[1.3] text-faint">{line}</small></span></Link>)}
      {!found.length && <p className="px-3.5 py-2.5 text-faint">Nenhuma configuração com “{search}”.</p>}</div>
  </nav>
}
