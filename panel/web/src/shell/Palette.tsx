import {CornerDownLeft, Layers, Plus, Power, RotateCw, ScrollText, Search, ServerIcon, UserCog, UserRound, type LucideIcon} from 'lucide-react'
import {useEffect, useRef, useState, type KeyboardEvent, type ReactNode} from 'react'
import {link} from '../address'
import type {Server} from '../api/types'
import {openCreate} from '../home/Create'
import {act} from '../servers/actions'
import {isReady, isRunning, kindOf, status, useServers} from '../state'
import {store} from '../store'
import {Dot} from '../ui'
import {sift, type Findable} from './found'

const opened = store(false)
export const openPalette = () => opened.set(true)
const MAC = /Mac|iPhone|iPad/.test(navigator.userAgent)
export const KEYS = MAC ? '⌘ K' : 'Ctrl K'

interface Item extends Findable {
  key: string
  picture: ReactNode
  detail?: ReactNode
  /** Onde fica, ou o que faz. */
  to?: string
  run?: () => unknown
}
interface Group { title: string, items: Item[] }

const icon = (Icon: LucideIcon) => <Icon size={19} aria-hidden/>
const page = (name: string, to: string, Icon: LucideIcon, also = ''): Item => ({key: to, name, also, to, picture: icon(Icon)})
/** `also` são outras palavras com que se procura. */
const PAGES: Item[] = [page('Servidores', link('servidor'), Layers, 'início lista'), page('Administração', link('admin'), UserCog, 'visão geral máquina memória processador disco portas'),
  page('Atividade', link('admin', 'atividade'), ScrollText, 'registro quem mudou log'), page('Conta', link('conta'), UserRound, 'senha')]
const TABS = [['arquivos', 'Arquivos', 'pasta configuração plugins mods'], ['agenda', 'Agenda', 'reinício horário'], ['backups', 'Backups', 'cópia restaurar'], ['rede', 'Rede', 'endereço porta'], ['inicio', 'Inicialização', 'memória java variáveis'], ['ajustes', 'Ajustes', 'nome reinstalar apagar']] as const

/** O que se pode fazer agora com cada servidor. */
const actions = (servers: Server[]): Item[] => [{key: 'create', name: 'Criar servidor', also: 'novo', picture: icon(Plus), run: openCreate},
  ...servers.filter(one => isReady(one) && (one.state === 'ON' || !isRunning(one))).map((server): Item => {
    const start = !isRunning(server)
    return {key: 'do' + server.id, name: (start ? 'Ligar ' : 'Reiniciar ') + server.name, picture: icon(start ? Power : RotateCw), run: () => act(server, start ? 'start' : 'restart')}
  })]

/** A busca que abre com Ctrl K, em qualquer página. */
export function Palette() {
  const open = opened.use()
  useEffect(() => {
    const press = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(MAC ? event.metaKey : event.ctrlKey) || event.shiftKey || event.altKey) return
      event.preventDefault()
      if (!document.querySelector('dialog[open]:not(.palette)')) opened.set(!opened.get())
    }
    addEventListener('keydown', press)
    return () => removeEventListener('keydown', press)
  }, [])
  return open && <Finder/>
}

function Finder() {
  const dialog = useRef<HTMLDialogElement>(null), list = useRef<HTMLDivElement>(null), {state, lost} = useServers(), [text, setText] = useState(''), [pointed, point] = useState(0), search = text.trim()
  useEffect(() => { dialog.current?.showModal() }, [])
  const all = state?.servers || [], servers = all.map((server): Item => {
    const [mood, said] = status(server)
    return {key: 's' + server.id, name: server.name, also: 'servidor console ' + kindOf(server), to: link('servidor', server.id), picture: icon(ServerIcon), detail: <><Dot mood={mood}/>{said}</>}
  })
  const parts = all.flatMap(server => TABS.map(([path, name, also]): Item => ({key: server.id + path, name: `${name} de ${server.name}`, also, to: link('servidor', server.id + '/' + path), picture: icon(ServerIcon)})))
  const some = (title: string, items: Item[], most: number): Group => ({title, items: items.slice(0, most)}), doing = lost ? [] : actions(all)
  const groups = (search ? [some('Servidores', sift(servers, search), 6), some('Páginas', sift([...PAGES, ...parts], search), 8), some('Fazer', sift(doing, search), 6)]
    : [some('Servidores', servers, 8), some('Fazer', doing, 4), some('Páginas', PAGES, 10)]).filter(group => group.items.length)
  const items = groups.flatMap(group => group.items), at = Math.min(pointed, items.length - 1)
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block: 'nearest'}) }, [at])

  const close = () => dialog.current?.close()
  function choose(item?: Item) {
    if (!item) return
    close()
    if (item.to !== undefined) location.hash = item.to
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
  return <dialog ref={dialog} className="palette" aria-label="Busca" onClose={() => opened.set(false)} onClick={event => event.target === dialog.current && close()}>
    <label><Search size={19} aria-hidden/><input autoFocus value={text} placeholder="Servidor, página ou ação" autoComplete="off" autoCapitalize="none" spellCheck={false} role="combobox" aria-expanded aria-controls="found" aria-activedescendant={items[at] && 'found-' + items[at].key}
      onChange={event => { setText(event.target.value); point(0) }} onKeyDown={press}/><button type="button" onClick={close}><kbd>Esc</kbd></button></label>
    <div className="found" id="found" role="listbox" ref={list}>
      {groups.map(group => <div key={group.title} role="group" aria-label={group.title}><h3>{group.title}</h3>{group.items.map(item => <div key={item.key} id={'found-' + item.key} role="option" aria-selected={item === items[at]} onPointerMove={() => items[at] !== item && point(items.indexOf(item))} onClick={() => choose(item)}>
        <span className="sign">{item.picture}</span><b>{item.name}</b>{item.detail && <small>{item.detail}</small>}<CornerDownLeft size={15} aria-hidden/></div>)}</div>)}
      {search && !items.length && <p className="faint">Nada com “{search}”. Procure pelo nome do servidor, pela página ou pelo que quer fazer.</p>}
    </div>
  </dialog>
}
