import {CornerDownLeft, FolderGit2, History, Layers, Package, Plus, Power, RotateCw, Search, UserCog, UserRound, type LucideIcon} from 'lucide-react'
import {useEffect, useRef, useState, type KeyboardEvent, type ReactNode} from 'react'
import {useLocation, useNavigate} from 'react-router'
import {ACCOUNT, ADMIN, FOLLOWED, GITHUB, HOME, MODPACKS, serverPath} from '../address'
import type {Server} from '../api/types'
import {openCreate} from '../home/Create'
import {Mark} from '../marks/Mark'
import {act} from '../servers/actions'
import {partsOf, tabsOf} from '../servers/tabs'
import {isReady, isRunning, kindOf, status, useServers} from '../state'
import {store} from '../store'
import {Dot} from '../ui'
import {cx} from '../ui/looks'
import {sift, type Findable} from './found'

const opened = store(false)
export const openPalette = () => opened.set(true)
const MAC = /Mac|iPhone|iPad/.test(navigator.userAgent)
export const KEYS = MAC ? '⌘ K' : 'Ctrl K'

interface Item extends Findable {
  key: string
  picture: ReactNode
  detail?: ReactNode
  /** Where it is, or what it does. */
  to?: string
  run?: () => unknown
}
interface Group { title: string, items: Item[] }

const icon = (Icon: LucideIcon) => <Icon size={19} aria-hidden/>
const page = (name: string, to: string, Icon: LucideIcon, also = ''): Item => ({key: to, name, also, to, picture: icon(Icon)})
/** `also` are other words it is searched by. */
const PAGES: Item[] = [page('Servidores', HOME, Layers, 'início lista'), page('Modpacks', MODPACKS, Package, 'criar servidor mods'), page('Criar do GitHub', GITHUB, FolderGit2, 'servidor repositório novo'), page('Administração', ADMIN, UserCog, 'visão geral máquina memória ram processador disco portas'),
  page('GitHub', FOLLOWED, FolderGit2, 'repositórios versão nova atualizar conectar conta'), page('Atividade', ADMIN + '/atividade', History, 'registro quem mudou log'), page('Conta', ACCOUNT, UserRound, 'senha')]

/** What can be done now with each server. */
const actions = (servers: Server[]): Item[] => [{key: 'create', name: 'Criar servidor', also: 'novo', picture: icon(Plus), run: () => openCreate()},
  ...servers.filter(one => isReady(one) && (one.state === 'ON' || !isRunning(one))).map((server): Item => {
    const start = !isRunning(server)
    return {key: 'do' + server.id, name: (start ? 'Ligar ' : 'Reiniciar ') + server.name, picture: icon(start ? Power : RotateCw), run: () => act(server, start ? 'start' : 'restart')}
  })]

/** The search that opens with Ctrl K, on any page. */
export function Palette() {
  const open = opened.use()
  useEffect(() => {
    const press = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(MAC ? event.metaKey : event.ctrlKey) || event.shiftKey || event.altKey) return
      event.preventDefault()
      if (!document.querySelector('dialog[open]:not([data-palette])')) opened.set(!opened.get())
    }
    addEventListener('keydown', press)
    return () => removeEventListener('keydown', press)
  }, [])
  return open && <Finder/>
}

function Finder() {
  const dialog = useRef<HTMLDialogElement>(null), list = useRef<HTMLDivElement>(null), {state, lost} = useServers(), navigate = useNavigate(), here = useLocation().pathname.split('/')[2], [text, setText] = useState(''), [pointed, point] = useState(0), search = text.trim()
  useEffect(() => { dialog.current?.showModal() }, [])
  //the open server comes first
  const all = (state?.servers || []).toSorted((a, b) => Number(b.id === here) - Number(a.id === here)), servers = all.map((server): Item => {
    const [mood, said] = status(server)
    return {key: 's' + server.id, name: server.name, also: 'servidor console ' + kindOf(server), to: serverPath(server.id), picture: <Mark software={server.software} size={30}/>, detail: <><Dot mood={mood}/>{said}</>}
  })
  const inside = (server: Server, path: string, name: string, also: string, Icon: LucideIcon): Item => ({key: server.id + path, name: `${name} de ${server.name}`, also, to: serverPath(server.id, path), picture: icon(Icon)})
  const parts = all.flatMap(server => [...tabsOf(server).slice(1).map(one => inside(server, one.path, one.name, one.also, one.icon)),
    ...partsOf(server).slice(1).map(one => inside(server, 'configuracoes/' + one.path, one.name, ['configurações', ...one.has, one.also].join(' '), one.icon))])
  const some = (title: string, items: Item[], most: number): Group => ({title, items: items.slice(0, most)}), doing = lost ? [] : actions(all)
  const groups = (search ? [some('Servidores', sift(servers, search), 6), some('Páginas', sift([...PAGES, ...parts], search), 8), some('Fazer', sift(doing, search), 6)]
    : [some('Servidores', servers, 8), some('Fazer', doing, 4), some('Páginas', PAGES, 10)]).filter(group => group.items.length)
  const items = groups.flatMap(group => group.items), at = Math.min(pointed, items.length - 1)
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block: 'nearest'}) }, [at])

  const close = () => dialog.current?.close()
  function choose(item?: Item) {
    if (!item) return
    close()
    if (item.to !== undefined) navigate(item.to)
    else item.run?.()
  }
  function press(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown') point((at + 1) % items.length)
    else if (event.key === 'ArrowUp') point((at - 1 + items.length) % items.length)
    else if (event.key === 'Enter') choose(items[at])
    else return
    event.preventDefault()
  }
  return <dialog ref={dialog} className="mx-auto mt-[11dvh] max-h-[min(620px,78dvh)] w-[min(620px,100vw-32px)] flex-col overflow-hidden rounded-window bg-float text-ink shadow-window backdrop:animate-fade backdrop:bg-black/72 open:flex open:animate-pop max-md:m-0 max-md:h-dvh max-md:max-h-none max-md:w-screen max-md:max-w-none max-md:rounded-none" data-palette aria-label="Busca" onClose={() => opened.set(false)} onClick={event => event.target === dialog.current && close()}>
    <label className="flex flex-none items-center gap-[21px] border-b border-line pr-4.5 pl-6.5 text-faint"><Search size={19} aria-hidden/><input className="h-14 min-w-0 flex-1 text-lg text-ink outline-none placeholder:text-faint" autoFocus value={text} placeholder="Servidor, página ou ação" autoComplete="off" autoCapitalize="none" spellCheck={false} role="combobox" aria-expanded aria-controls="found" aria-activedescendant={items[at] && 'found-' + items[at].key}
      onChange={event => { setText(event.target.value); point(0) }} onKeyDown={press}/><button type="button" className="p-1.5" onClick={close}><kbd className="rounded-full bg-raised px-2 py-[3px] font-sans text-xs leading-[1.3] font-medium whitespace-nowrap text-soft">Esc</kbd></button></label>
    <div className="overflow-auto px-2 pt-1.5 pb-2.5" id="found" role="listbox" ref={list}>
      {groups.map(group => <div key={group.title} role="group" aria-label={group.title}><h3 className="px-3.5 pt-2.5 pb-[5px] text-[13.5px] text-faint">{group.title}</h3>{group.items.map(item => <div key={item.key} id={'found-' + item.key} role="option" aria-selected={item === items[at]} onPointerMove={() => items[at] !== item && point(items.indexOf(item))} onClick={() => choose(item)}
        className="group flex min-h-11.5 cursor-pointer items-center gap-[13px] rounded-field py-1 pr-3.5 pl-2.5 aria-selected:bg-raised">
        <span className="grid w-8.5 flex-none place-items-center text-soft">{item.picture}</span><b className="truncate">{item.name}</b>{item.detail && <small className="ml-auto flex items-center gap-[7px] text-[13.5px] whitespace-nowrap text-faint">{item.detail}</small>}<CornerDownLeft className={cx('flex-none text-soft opacity-0 group-aria-selected:opacity-100', !item.detail && 'ml-auto')} size={15} aria-hidden/></div>)}</div>)}
      {search && !items.length && <p className="px-2.5 py-4 text-faint">Nada com “{search}”. Procure pelo nome do servidor, pela página ou pelo que quer fazer.</p>}
    </div>
  </dialog>
}
