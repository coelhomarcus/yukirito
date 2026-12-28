import {ChevronRight, ClipboardCopy, CopyPlus, Download, Ellipsis, FileArchive, FilePlus, FolderInput, FolderPlus, Link2, ListChecks, PackageOpen, Pencil, Trash2, Upload} from 'lucide-react'
import {useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent} from 'react'
import {fileLink} from '../api/client'
import type {Entry} from '../api/types'
import {useWatch} from '../api/watch'
import {Choice, copy, MenuAt} from '../ui'
import {cx} from '../ui/looks'
import {bytes, moment, plural} from '../words'
import {FileIcon} from './FileIcon'
import type {Asking} from './Naming'
import {inside, isIn, isZip, nameOf, parentOf, sorted} from './place'
import {outermost, type Work} from './work'

/** What can be done with the files. */
export interface Acts {
  busy: boolean
  ask: (asking: Asking) => void
  zip: (paths: string[]) => void
  unzip: (path: string) => void
  twin: (path: string) => void
  erase: (paths: string[]) => void
  /** Picks files of the computer. */
  pick: (folder: string) => void
  /** Files of the computer let go over a folder. */
  drop: (event: DragEvent, folder: string) => void
  move: (paths: string[], folder: string) => void
}
interface Props {
  server: string
  work: Work
  /** The file in front. */
  now: string
  unsaved: readonly string[]
  acts: Acts
  marked: readonly string[]
  mark: (paths: string[]) => void
  open: (path: string) => void
  fold: (folder: string, away: boolean) => void
  /** The folder where something new goes. */
  aim: (folder: string) => void
}
interface Menu { x: number, y: number, path: string, entry?: Entry }

const ITEM = '[role=treeitem]'
/** What is being dragged, which the browser only tells at the end. */
let dragged: readonly string[] | undefined

/** The files and folders of a server, each folder with its things below it. */
export function Tree(props: Props) {
  const {server, acts, marked, mark, work} = props, box = useRef<HTMLDivElement>(null), from = useRef(''), [menu, setMenu] = useState<Menu>(), [over, setOver] = useState<string>(), [picking, setPicking] = useState(false)
  const many = picking && marked.length > 0, items = () => [...box.current!.querySelectorAll<HTMLElement>(ITEM)]
  if (picking && !marked.length) setPicking(false)

  function press(event: MouseEvent, path: string, {folder, link}: Entry) {
    if (event.metaKey || event.ctrlKey || many) {
      from.current = path
      return mark(marked.includes(path) ? marked.filter(one => one !== path) : [...marked, path])
    }
    if (event.shiftKey && from.current) {
      const all = items().map(item => item.dataset.path!), a = all.indexOf(from.current), b = all.indexOf(path)
      if (a >= 0) return mark(all.slice(Math.min(a, b), Math.max(a, b) + 1))
    }
    from.current = path
    mark([])
    props.aim(folder ? path : parentOf(path))
    if (folder) props.fold(path, work.folders.includes(path))
    else if (!link) props.open(path)
  }
  function key(event: KeyboardEvent) {
    const item = (event.target as HTMLElement).closest<HTMLElement>(ITEM), path = item?.dataset.path
    if (event.target !== item || !path) return
    const all = items(), at = all.indexOf(item), open = item.getAttribute('aria-expanded'), to = (next?: HTMLElement | null) => next?.focus()
    const doing: Record<string, () => void> = {
      ArrowDown: () => to(all[at + 1]), ArrowUp: () => to(all[at - 1]), Home: () => to(all[0]), End: () => to(all.at(-1)),
      ArrowRight: () => open === 'false' ? item.click() : open && to(all[at + 1]),
      ArrowLeft: () => open === 'true' ? item.click() : to(all.find(one => one.dataset.path === parentOf(path))),
      Enter: () => item.click(), ' ': () => item.click(), F2: () => acts.ask({what: 'rename', path}), Delete: () => acts.erase(chosen(path)),
      Escape: () => mark([])
    }
    if (!doing[event.key]) return
    event.preventDefault()
    doing[event.key]!()
  }
  /** What is chosen, if this is part of it, or only this. */
  const chosen = (path: string) => marked.includes(path) ? outermost(marked) : [path]
  function show(event: MouseEvent, path: string, entry?: Entry) {
    event.preventDefault()
    event.stopPropagation()
    const {left, bottom} = event.currentTarget.getBoundingClientRect(), mouse = event.type === 'contextmenu' && event.clientX > 0
    if (!marked.includes(path)) mark([])
    setMenu({x: mouse ? event.clientX : left, y: mouse ? event.clientY : bottom + 4, path, entry})
  }

  const fits = (folder: string) => !dragged || dragged.every(path => !isIn(folder, path)) && dragged.some(path => parentOf(path) !== folder)
  /** The folder under the mouse, or the one the file is in. */
  const under = (event: DragEvent) => {
    const item = (event.target as Element).closest<HTMLElement>(ITEM)
    return !item ? '' : item.ariaExpanded ? item.dataset.path! : parentOf(item.dataset.path!)
  }
  const drag = {
    onDragStart: (event: DragEvent) => {
      const path = (event.target as Element).closest<HTMLElement>(ITEM)?.dataset.path
      if (!path) return
      dragged = chosen(path)
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('application/x-files', 'files') //one needs something, and the editor would write a text
    },
    onDragEnd: () => {
      dragged = undefined
      setOver(undefined)
    },
    onDragOver: (event: DragEvent) => {
      const folder = under(event), good = fits(folder) && (!!dragged || event.dataTransfer.types.includes('Files'))
      setOver(good ? folder : undefined)
      if (good) event.preventDefault()
    },
    onDragLeave: (event: DragEvent) => event.currentTarget.contains(event.relatedTarget as Node) || setOver(undefined),
    onDrop: (event: DragEvent) => {
      const folder = under(event)
      event.preventDefault()
      event.stopPropagation()
      setOver(undefined)
      if (dragged) acts.move([...dragged], folder)
      else acts.drop(event, folder)
      dragged = undefined
    }
  }
  return <>
    <div ref={box} role="tree" aria-label="Arquivos do servidor" aria-multiselectable className={cx('min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-field px-2 pb-6 -outline-offset-2 outline-2', over === '' ? 'outline-ink' : 'outline-transparent')} onKeyDown={key} onContextMenu={event => show(event, '')} {...drag}>
      <Things {...props} folder="" depth={0} over={over} many={many} press={press} show={show}/></div>
    {menu && <MenuAt x={menu.x} y={menu.y} close={() => setMenu(undefined)}><Choices {...menu} server={server} acts={acts} chosen={chosen(menu.path)} pick={() => { mark([menu.path]); setPicking(true) }}/></MenuAt>}
  </>
}

interface Level extends Props {
  folder: string
  depth: number
  over?: string
  many: boolean
  press: (event: MouseEvent, path: string, entry: Entry) => void
  show: (event: MouseEvent, path: string, entry?: Entry) => void
}
const indent = (depth: number) => ({paddingLeft: 6 + depth * 14}), QUIET = 'flex min-h-7.5 items-center gap-2 text-md text-faint max-md:min-h-11'

/** What is in a folder. */
function Things(props: Level) {
  const {server, folder, depth} = props, {data, error} = useWatch('files', {server, path: folder}, 10_000)
  if (!data) return <p className={cx(QUIET, 'animate-late')} style={indent(depth + 1)}>{error ? error.message : 'Carregando...'}</p>
  if (!data.files.length) return <p className={QUIET} style={indent(depth + 1)}>{folder ? 'Pasta vazia' : 'Não há nada aqui. Arraste arquivos para cá.'}</p>
  return sorted(data.files).map(entry => <Item key={entry.name} {...props} entry={entry} path={inside(folder, entry.name)}/>)
}

function Item(props: Level & {entry: Entry, path: string}) {
  const {entry, path, depth, work, now, unsaved, marked, over, many, press, show} = props, {name, folder, link} = entry
  const open = !!folder && work.folders.includes(path), left = folder ? !open && unsaved.some(one => isIn(one, path)) : unsaved.includes(path), picked = marked.includes(path), row = useRef<HTMLDivElement>(null)
  useEffect(() => { if (now === path) row.current!.scrollIntoView({block: 'nearest'}) }, [now === path]) //the file in front shows where it is
  return <>
    <div ref={row} role="treeitem" data-path={path} tabIndex={now ? now === path ? 0 : -1 : depth ? -1 : 0} draggable={!many} aria-level={depth + 1} aria-expanded={folder ? open : undefined} aria-selected={picked || now === path} aria-label={name + (left ? ', falta salvar' : '')} title={folder || link ? undefined : `${bytes(entry.size)}, mudado em ${moment(entry.modified)}`}
      style={indent(depth)} onClick={event => press(event, path, entry)} onContextMenu={event => show(event, path, entry)}
      className={cx('group/item relative flex min-h-7.5 cursor-pointer items-center gap-1.5 rounded-[10px] pr-1 text-md select-none focus-visible:-outline-offset-2 max-md:min-h-11 max-md:text-base', over === path && folder ? 'bg-lit text-ink' : picked ? 'bg-pink-fill/35 text-ink' : now === path ? 'bg-raised text-ink' : 'text-soft hover:bg-white/5 hover:text-ink')}>
      {many && <input type="checkbox" className="pointer-events-none m-0 size-4 flex-none accent-ink" checked={picked} readOnly tabIndex={-1} aria-hidden/>}
      <span className="flex-none text-faint max-md:p-1.5" onClick={event => { if (many && folder) { event.stopPropagation(); props.fold(path, open) } }}>{/* while several are chosen, only this opens the folder */}<ChevronRight className={cx('transition-[rotate]', !folder && 'invisible', open && 'rotate-90')} size={14} aria-hidden/></span>
      <FileIcon of={entry} open={open}/><span className="min-w-0 flex-1 truncate">{name}</span>
      {link && <Link2 className="flex-none text-faint" size={14} aria-label="atalho"/>}
      {left && <i className="mx-1.5 size-2 flex-none rounded-full bg-yellow" aria-hidden/>}
      <button type="button" tabIndex={-1} className="hidden size-6.5 flex-none place-items-center rounded-full text-faint group-focus-within/item:grid group-hover/item:grid hover:bg-white/10 hover:text-ink max-md:grid max-md:size-10" data-tip="Mais" aria-label={'Mais de ' + name} onClick={event => show(event, path, entry)}><Ellipsis size={16} aria-hidden/></button></div>
    {open && <div role="group"><Things {...props} folder={path} depth={depth + 1}/></div>}
  </>
}

/** What can be done with what is under the mouse, with all that is chosen or, outside them, with the folder of the server. */
function Choices({path, entry, server, acts, chosen, pick}: Menu & {server: string, acts: Acts, chosen: string[], pick: () => void}) {
  const {busy} = acts, folder = !entry || !!entry.folder, link = entry?.link, clash = new Set(chosen.map(nameOf)).size < chosen.length
  if (chosen.length > 1) return <><p className="px-3.5 pt-2 pb-1.5 text-md text-faint">{plural(chosen.length, 'escolhido', 'escolhidos')}</p>
    <Choice icon={FolderInput} disabled={busy} onClick={() => acts.ask({what: 'move', paths: chosen})}>Mover</Choice>{!clash && <Choice icon={FileArchive} disabled={busy} onClick={() => acts.zip(chosen)}>Compactar num .zip</Choice>}
    <Choice icon={Trash2} bad disabled={busy} onClick={() => acts.erase(chosen)}>Apagar</Choice></>
  return <>
    {folder && !link && <><Choice icon={FilePlus} onClick={() => acts.ask({what: 'file', folder: path})}>Novo arquivo</Choice><Choice icon={FolderPlus} onClick={() => acts.ask({what: 'folder', folder: path})}>Nova pasta</Choice><Choice icon={Upload} onClick={() => acts.pick(path)}>Enviar arquivos para cá</Choice></>}
    {entry && <>{folder && !link && <hr className="mx-3.5 my-1.5 border-line"/>}
      <Choice icon={Pencil} disabled={busy} onClick={() => acts.ask({what: 'rename', path})}>Mudar o nome</Choice><Choice icon={FolderInput} disabled={busy} onClick={() => acts.ask({what: 'move', paths: [path]})}>Mover</Choice>
      {!link && <Choice icon={CopyPlus} disabled={busy} onClick={() => acts.twin(path)}>Duplicar</Choice>}
      {!link && (isZip(path) ? <Choice icon={PackageOpen} disabled={busy} onClick={() => acts.unzip(path)}>Extrair aqui</Choice> : <Choice icon={FileArchive} disabled={busy} onClick={() => acts.zip([path])}>Compactar num .zip</Choice>)}
      {!link && !folder && <Choice icon={Download} href={fileLink(server, path)}>Baixar</Choice>}
      <Choice icon={ClipboardCopy} onClick={() => copy(path, 'Caminho copiado.')}>Copiar o caminho</Choice><Choice icon={ListChecks} onClick={pick}>Escolher vários</Choice>
      <Choice icon={Trash2} bad disabled={busy} onClick={() => acts.erase([path])}>Apagar</Choice></>}
  </>
}
