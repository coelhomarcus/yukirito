import {ChevronDown, Layers, LogOut, RotateCw, Search, UserCog, UserRound, WifiOff, type LucideIcon} from 'lucide-react'
import {useEffect, useRef, useState, type ReactNode} from 'react'
import {Link, Navigate, Route, Routes, useLocation, useNavigate} from 'react-router'
import {AccountPage} from '../account/Account'
import {ACCOUNT, ADMIN, GITHUB, HOME, MODPACKS} from '../address'
import {Admin} from '../admin/Admin'
import {Choose} from '../github/Choose'
import {Review} from '../github/Review'
import {Create} from '../home/Create'
import {Dashboard} from '../home/Dashboard'
import {PackPage} from '../modpacks/PackPage'
import {Packs} from '../modpacks/Packs'
import {ServerPage} from '../servers/ServerPage'
import {useServers} from '../state'
import {Button, Choice, Letter} from '../ui'
import {cx, MENU} from '../ui/looks'
import {useOutside} from '../ui/outside'
import {Brand} from './Brand'
import {KEYS, openPalette, Palette} from './Palette'
import {Page} from './Page'
import {Safe} from './Safe'

/** The panel from the inside: the top bar, with a button for each place, and what is open. */
export function Shell({user, leave}: {user: string, leave: () => void}) {
  const {pathname} = useLocation(), {state, lost, error} = useServers(), [, page = '', id, tab, part] = pathname.split('/')
  const server = page === 'servidor' ? state?.servers.find(one => one.id === id) : undefined, name = server?.name || ('/' + page === ADMIN ? 'Administração' : '/' + page === ACCOUNT ? 'Conta' : '/' + page === MODPACKS ? 'Modpacks' : '/' + page === GITHUB ? 'Criar do GitHub' : 'Servidores')
  //each server, each of its tabs and each part of Configurações and of Administração starts from the top
  const spot = [page, id, page === 'servidor' && tab, tab === 'configuracoes' && part].join('/')
  useEffect(() => { document.title = name + ' · Yukirito' }, [name])
  useEffect(() => { scrollTo(0, 0) }, [spot])
  const filled = !!server && tab === 'arquivos' //the editor goes down to the end of the screen, and rolls by itself
  const version = document.body.dataset.version, old = !!state && !!version && !version.startsWith('{') && state.panel !== version
  return <div className={cx('flex flex-col', filled ? 'h-dvh' : 'min-h-dvh')}>
    <header className="bg-card"><div className="frame flex h-14 items-center justify-between">
      <Link className="flex items-center gap-3 text-xl font-medium tracking-title max-md:gap-2.5 max-md:text-[19px]" to={HOME} aria-label="Yukirito, os servidores"><Brand/></Link>
      <nav className="-mr-2.5 flex items-center gap-1 max-md:gap-0" aria-label="Painel">
        <Place to={HOME} name="Servidores" icon={Layers} on={!page || page === 'servidor' || '/' + page === MODPACKS || '/' + page === GITHUB}/>
        <Place to={ADMIN} name="Administração" icon={UserCog} on={'/' + page === ADMIN}/>
        <button type="button" className={cx(PLACE, 'grid w-10 place-items-center')} data-tip={'Procurar, ' + KEYS} aria-label="Procurar servidor, página ou ação" onClick={openPalette}><Search size={20} aria-hidden/></button>
        <Person user={user} on={'/' + page === ACCOUNT} leave={leave}/>
      </nav>
    </div></header>
    <Palette/><Create/>
    {(old || lost) && <div className={cx('frame grid gap-2', server ? 'my-2.5' : 'mt-4 -mb-2')}>
      {old && <Strip icon={RotateCw} role="status" act={<Button small onClick={() => location.reload()}>Recarregar</Button>}>O painel foi atualizado.</Strip>}
      {lost && <Strip icon={WifiOff} role="alert" bad>{error}</Strip>}</div>}
    <Safe key={page === 'servidor' ? page + id : page} at={pathname}><Routes>
      <Route index element={<Page><Dashboard/></Page>}/>
      <Route path="servidor/:id/*" element={<ServerPage/>}/>
      <Route path="modpacks" element={<Page><Packs/></Page>}/>
      <Route path="modpacks/:pack" element={<Page><PackPage/></Page>}/>
      <Route path="github" element={<Page><Choose/></Page>}/>
      <Route path="github/:owner/:name" element={<Page><Review/></Page>}/>
      <Route path="admin/*" element={<Admin/>}/>
      <Route path="conta" element={<Page><AccountPage user={user}/></Page>}/>
      <Route path="*" element={<Navigate to={HOME} replace/>}/>
    </Routes></Safe>
    {!filled && <footer className="mx-auto mt-auto px-4 pt-2 pb-6 text-sm text-faint">Yukirito</footer>}
  </div>
}

const PLACE = 'h-10 rounded-[13px] text-soft transition-colors hover:bg-white/5 hover:text-ink focus-visible:-outline-offset-2 aria-[current]:bg-raised aria-[current]:text-ink aria-expanded:bg-raised'
/** On the phone, only its icon. */
const Place = ({to, name, icon: Icon, on}: {to: string, name: string, icon: LucideIcon, on: boolean}) =>
  <Link className={cx(PLACE, 'flex items-center gap-2 px-3.5 font-medium max-md:px-[11px]')} to={to} aria-label={name} aria-current={on ? 'page' : undefined}><Icon size={18} aria-hidden/><span className="max-md:hidden">{name}</span></Link>

/** Who is in, with what is theirs. */
function Person({user, on, leave}: {user: string, on: boolean, leave: () => void}) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), navigate = useNavigate()
  useOutside(box, open, () => setOpen(false))
  return <div ref={box} className="relative"><button type="button" className={cx(PLACE, 'flex items-center gap-1.5 px-2')} aria-label={'Conta de ' + user} aria-expanded={open} aria-current={on ? 'page' : undefined} onClick={() => setOpen(!open)}><Letter className="size-6 bg-pink-fill text-sm text-white" of={user}/><ChevronDown className={cx('transition-[rotate] duration-200 ease-soft', open && 'rotate-180')} size={15} aria-hidden/></button>
    {open && <div className={cx(MENU, 'absolute top-[calc(100%+8px)] right-0 z-20 min-w-50 origin-[calc(100%-20px)_0]')} onClick={() => setOpen(false)}><p className="px-3.5 pt-1.5 pb-2 text-md text-faint wrap-anywhere">{user}</p><Choice icon={UserRound} onClick={() => navigate(ACCOUNT)}>Conta</Choice><Choice icon={LogOut} onClick={leave}>Sair</Choice></div>}</div>
}

const Strip = ({icon: Icon, bad, role, act, children}: {icon: LucideIcon, bad?: boolean, role: string, act?: ReactNode, children: ReactNode}) =>
  <div className={cx('flex min-h-12 items-center gap-3 rounded-surface py-2 pr-2 pl-5 font-medium', bad ? 'bg-[#3f0e0e] text-[#ff9da1]' : 'bg-raised')} role={role}><Icon size={17} aria-hidden/><p className="mr-auto">{children}</p>{act}</div>
