import {Layers, LogOut, RotateCw, Search, UserCog, WifiOff, type LucideIcon} from 'lucide-react'
import {useEffect, type ReactNode} from 'react'
import {AccountPage} from '../account/Account'
import {link, split, useAddress, type Address, type Page} from '../address'
import {Admin} from '../admin/Admin'
import {Create} from '../home/Create'
import {Dashboard} from '../home/Dashboard'
import {Mark} from '../marks/Mark'
import {ServerPage} from '../servers/ServerPage'
import {status, useServers} from '../state'
import {Button, Dot} from '../ui'
import {Brand} from './Brand'
import {KEYS, openPalette, Palette} from './Palette'
import {Safe} from './Safe'
import './shell.css'

const NAMES: Record<Page, string> = {servidor: 'Servidores', admin: 'Administração', conta: 'Conta'}

/** The panel from the inside: the top bar, with a button for each place, and what is open. */
export function Shell({user, leave}: {user: string, leave: () => void}) {
  const address = useAddress(), {state, lost, error} = useServers(), {page, path} = address, [head, rest] = split(path)
  const server = page === 'servidor' && head ? state?.servers.find(one => one.id === head) : undefined, name = server?.name || NAMES[page]
  //each server, each of its tabs and each part of Administração starts from the top
  const spot = [page, head, page === 'servidor' && split(rest)[0]].join('/')
  useEffect(() => { document.title = name + ' · yukirito' }, [name])
  useEffect(() => { scrollTo(0, 0) }, [spot])
  const version = document.body.dataset.version, old = !!state && !!version && !version.startsWith('{') && state.panel !== version
  return <div className="shell">
    <header className="top"><div>
      <div className="where"><a className="logo" href="#" aria-label="yukirito, os servidores"><Brand/></a>
        {server && <><span className="slash" aria-hidden>/</span><a className="open" href={link('servidor', server.id)} title={status(server)[1]}><Mark software={server.software} size={26}/><b>{server.name}</b><Dot mood={status(server)[0]}/></a></>}</div>
      <nav aria-label="Painel">
        <button type="button" data-tip={'Procurar, ' + KEYS} aria-label="Procurar servidor, página ou ação" onClick={openPalette}><Search size={20} aria-hidden/></button>
        <Place href="#" name="Servidores" icon={Layers} on={page === 'servidor'}/>
        <Place href={link('admin')} name="Administração" icon={UserCog} on={page === 'admin'}/>
        <Place href={link('conta')} name="Conta" on={page === 'conta'}><i className="letter" aria-hidden>{user.slice(0, 1).toUpperCase()}</i></Place>
        <button type="button" data-tip="Sair" aria-label="Sair" onClick={leave}><LogOut size={20} aria-hidden/></button>
      </nav>
    </div></header>
    <Palette/><Create/>
    {(old || lost) && <div className="strips">
      {old && <div className="strip" role="status"><RotateCw size={17} aria-hidden/><p>O painel foi atualizado.</p><Button small onClick={() => location.reload()}>Recarregar</Button></div>}
      {lost && <div className="strip bad" role="alert"><WifiOff size={17} aria-hidden/><p>{error}</p></div>}</div>}
    <Safe key={page === 'servidor' ? spot : page} at={page + path}><View {...address} user={user}/></Safe>
    <footer className="foot">yukirito</footer>
  </div>
}

const Place = ({href, name, icon: Icon, on, children}: {href: string, name: string, icon?: LucideIcon, on: boolean, children?: ReactNode}) =>
  <a href={href} data-tip={name} aria-label={name} aria-current={on ? 'page' : undefined}>{Icon && <Icon size={20} aria-hidden/>}{children}</a>

function View({page, path, user}: Address & {user: string}) {
  if (page === 'servidor') return path ? <ServerPage path={path}/> : <main><Dashboard/></main>
  return page === 'conta' ? <AccountPage user={user}/> : <Admin path={path}/>
}
