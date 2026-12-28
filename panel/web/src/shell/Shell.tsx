import {Layers, LogOut, RotateCw, Search, UserCog, WifiOff, type LucideIcon} from 'lucide-react'
import {useEffect, type ReactNode} from 'react'
import {Link, Navigate, Route, Routes, useLocation} from 'react-router'
import {AccountPage} from '../account/Account'
import {ACCOUNT, ADMIN, HOME, serverPath} from '../address'
import {Admin} from '../admin/Admin'
import {Create} from '../home/Create'
import {Dashboard} from '../home/Dashboard'
import {Mark} from '../marks/Mark'
import {ServerPage} from '../servers/ServerPage'
import {status, useServers} from '../state'
import {Button, Dot, Letter} from '../ui'
import {cx} from '../ui/looks'
import {Brand} from './Brand'
import {KEYS, openPalette, Palette} from './Palette'
import {Page} from './Page'
import {Safe} from './Safe'

/** The panel from the inside: the top bar, with a button for each place, and what is open. */
export function Shell({user, leave}: {user: string, leave: () => void}) {
  const {pathname} = useLocation(), {state, lost, error} = useServers(), [, page = '', id, tab] = pathname.split('/')
  const server = page === 'servidor' ? state?.servers.find(one => one.id === id) : undefined, name = server?.name || ('/' + page === ADMIN ? 'Administração' : '/' + page === ACCOUNT ? 'Conta' : 'Servidores')
  //each server, each of its tabs and each part of Administração starts from the top
  const spot = [page, id, page === 'servidor' && tab].join('/')
  useEffect(() => { document.title = name + ' · yukirito' }, [name])
  useEffect(() => { scrollTo(0, 0) }, [spot])
  const version = document.body.dataset.version, old = !!state && !!version && !version.startsWith('{') && state.panel !== version
  return <div className="flex min-h-dvh flex-col">
    <header className="bg-card"><div className="frame flex h-14 items-center justify-between">
      <div className="mr-3 flex min-w-0 items-center gap-3 max-md:mr-1.5 max-md:gap-2"><Link className={cx('flex items-center gap-3 text-xl font-medium tracking-title max-md:gap-2.5 max-md:text-[19px]', server && 'max-xs:hidden')} to={HOME} aria-label="yukirito, os servidores"><Brand className={server ? 'max-md:hidden' : 'max-xs:hidden'}/></Link>
        {/* which server one is in, on any of its tabs */}
        {server && <><span className="text-[20px] text-lit max-xs:hidden" aria-hidden>/</span><Link className="-ml-1 flex h-[38px] min-w-0 items-center gap-2.5 rounded-[13px] pr-3.5 pl-1.5 transition-colors hover:bg-raised max-md:-ml-1.5 max-md:pr-2 max-xs:ml-0" to={serverPath(server.id)} title={status(server)[1]}><Mark software={server.software} size={26}/><b className="truncate">{server.name}</b><Dot className="max-md:hidden" mood={status(server)[0]}/></Link></>}</div>
      <nav className="-mr-2.5 flex gap-1.5 max-md:gap-0.5" aria-label="Painel">
        <button type="button" className={PLACE} data-tip={'Procurar, ' + KEYS} aria-label="Procurar servidor, página ou ação" onClick={openPalette}><Search size={20} aria-hidden/></button>
        <Place to={HOME} name="Servidores" icon={Layers} on={!page || page === 'servidor'}/>
        <Place to={ADMIN} name="Administração" icon={UserCog} on={'/' + page === ADMIN}/>
        <Place to={ACCOUNT} name="Conta" on={'/' + page === ACCOUNT}><Letter className="size-6 bg-pink-fill text-sm text-white" of={user}/></Place>
        <button type="button" className={PLACE} data-tip="Sair" aria-label="Sair" onClick={leave}><LogOut size={20} aria-hidden/></button>
      </nav>
    </div></header>
    <Palette/><Create/>
    {(old || lost) && <div className={cx('frame grid gap-2', server ? 'my-2.5' : 'mt-4 -mb-2')}>
      {old && <Strip icon={RotateCw} role="status" act={<Button small onClick={() => location.reload()}>Recarregar</Button>}>O painel foi atualizado.</Strip>}
      {lost && <Strip icon={WifiOff} role="alert" bad>{error}</Strip>}</div>}
    <Safe key={page === 'servidor' ? spot : page} at={pathname}><Routes>
      <Route index element={<Page><Dashboard/></Page>}/>
      <Route path="servidor/:id/*" element={<ServerPage/>}/>
      <Route path="admin/*" element={<Admin/>}/>
      <Route path="conta" element={<Page><AccountPage user={user}/></Page>}/>
      <Route path="*" element={<Navigate to={HOME} replace/>}/>
    </Routes></Safe>
    <footer className="mx-auto mt-auto px-4 pt-2 pb-6 text-sm text-faint">yukirito</footer>
  </div>
}

const PLACE = 'grid size-10 place-items-center rounded-[13px] text-soft transition-colors hover:bg-white/5 hover:text-ink focus-visible:-outline-offset-2 aria-[current]:bg-raised aria-[current]:text-ink'
const Place = ({to, name, icon: Icon, on, children}: {to: string, name: string, icon?: LucideIcon, on: boolean, children?: ReactNode}) =>
  <Link className={PLACE} to={to} data-tip={name} aria-label={name} aria-current={on ? 'page' : undefined}>{Icon && <Icon size={20} aria-hidden/>}{children}</Link>

const Strip = ({icon: Icon, bad, role, act, children}: {icon: LucideIcon, bad?: boolean, role: string, act?: ReactNode, children: ReactNode}) =>
  <div className={cx('flex min-h-12 items-center gap-3 rounded-surface py-2 pr-2 pl-5 font-medium', bad ? 'bg-[#3f0e0e] text-[#ff9da1]' : 'bg-raised')} role={role}><Icon size={17} aria-hidden/><p className="mr-auto">{children}</p>{act}</div>
