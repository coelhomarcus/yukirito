import {Layers, LogOut, RotateCw, Search, UserCog, WifiOff, type LucideIcon} from 'lucide-react'
import {useEffect, type ReactNode} from 'react'
import {AccountPage} from '../account/Account'
import {link, split, useAddress, type Address, type Page} from '../address'
import {Admin} from '../admin/Admin'
import {Create} from '../home/Create'
import {Dashboard} from '../home/Dashboard'
import {ServerPage} from '../servers/ServerPage'
import {useServers} from '../state'
import {Button} from '../ui'
import {Brand} from './Brand'
import {KEYS, openPalette, Palette} from './Palette'
import {Safe} from './Safe'
import './shell.css'

const NAMES: Record<Page, string> = {servidor: 'Servidores', admin: 'Administração', conta: 'Conta'}

/** O painel por dentro: a barra do topo, com um botão para cada lugar, e o que está aberto. */
export function Shell({user, leave}: {user: string, leave: () => void}) {
  const address = useAddress(), {state, lost, error} = useServers(), {page, path} = address, [head, rest] = split(path)
  const name = page === 'servidor' && head && state?.servers.find(one => one.id === head)?.name || NAMES[page]
  //cada servidor, cada aba dele e cada parte da Administração começa do alto
  const spot = [page, head, page === 'servidor' && split(rest)[0]].join('/')
  useEffect(() => { document.title = name + ' · yukirito' }, [name])
  useEffect(() => { scrollTo(0, 0) }, [spot])
  const version = document.body.dataset.version, old = !!state && !!version && !version.startsWith('{') && state.panel !== version
  return <div className="shell">
    <header className="top"><div>
      <a className="logo" href="#"><Brand/></a>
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
