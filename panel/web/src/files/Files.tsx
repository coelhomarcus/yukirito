import {ChevronsDownUp, FileArchive, FileCode, FilePlus, FolderInput, FolderPlus, Maximize2, Minimize2, Trash2, Upload, X} from 'lucide-react'
import {useEffect, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type PointerEvent, type ReactNode} from 'react'
import {Navigate, useNavigate, useParams} from 'react-router'
import {fileAt} from '../address'
import {api} from '../api/client'
import {queries, refresh} from '../api/watch'
import type {Entry, Server} from '../api/types'
import {ask, attempt, Button, Empty, isWide, Modal, tell, tellWaiting} from '../ui'
import {Meter} from '../ui/Gauge'
import {cx} from '../ui/looks'
import {bytes, percent, plural} from '../words'
import {follow, forget, save, useUnsaved} from './drafts'
import {Naming, whereIs, type Asking} from './Naming'
import {Opened} from './Opened'
import {inside, isIn, nameOf, parentOf} from './place'
import {Tabs} from './Tabs'
import {Tree, type Acts} from './Tree'
import {cancel, send, sending} from './uploads'
import {closed, erased, folded, opened, outermost, renamed, setWork, unfolded, useWork, workOf} from './work'

/** The files of a server: all of them on the side, and the open ones in tabs. On the phone, one of the two at a time. */
export function Files({server: {id}}: {server: Server}) {
  const {'*': path = ''} = useParams(), navigate = useNavigate(), work = useWork(id), unsaved = useUnsaved(id), {tabs} = path ? opened(work, path) : work
  const [asking, setAsking] = useState<Asking>(), [closing, setClosing] = useState<string[]>(), [busy, setBusy] = useState(false), [whole, setWhole] = useState(false), [marked, mark] = useState<string[]>([])
  const aim = useRef(''), input = useRef<HTMLInputElement>(null), into = useRef(''), go = (to: string, replace = false) => navigate(fileAt(id, to), {replace})
  useEffect(() => {
    if (!path) return
    setWork(id, work => opened(work, path))
    aim.current = parentOf(path)
  }, [id, path])

  // ---- saving and closing

  async function keep(paths: readonly string[]) {
    if (busy || !paths.length) return !paths.length
    setBusy(true)
    const good = await attempt(async () => {
      for (const one of paths) {
        try {
          await save(id, one)
        } catch (e) {
          void refresh('file') //what is there now may be why
          throw new Error(`${nameOf(one)}: ${(e as Error).message}`)
        }
      }
    }, paths.length === 1 ? '' : `${paths.length} arquivos salvos.`)
    setBusy(false)
    return good
  }
  function shut(paths: readonly string[]) {
    setWork(id, work => closed(work, paths))
    forget(id, paths)
    if (paths.includes(path)) go(workOf(id).last, true)
  }
  const close = (paths: string[]) => paths.some(one => unsaved.includes(one)) ? setClosing(paths) : shut(paths)
  const latest = useRef(() => {})
  latest.current = () => { if (path && unsaved.includes(path)) void keep([path]) }
  useEffect(() => { //outside the text too, where the browser would save the page
    const press = (event: globalThis.KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 's' || event.defaultPrevented) return
      event.preventDefault()
      latest.current()
    }
    addEventListener('keydown', press)
    return () => removeEventListener('keydown', press)
  }, [])

  // ---- what is done with the files

  async function run(action: () => Promise<unknown>, done: string, waiting = '') {
    setBusy(true)
    if (waiting) tellWaiting(waiting)
    const good = await attempt(action, done)
    if (good) mark([])
    await refresh('files')
    setBusy(false)
    return good
  }
  /** The tabs, the open folders and what was typed go to the new place. */
  function carry(from: string, to: string) {
    setWork(id, work => renamed(work, from, to))
    follow(id, from, to)
    if (isIn(path, from)) go(to + path.slice(from.length), true)
  }
  const place = async (paths: readonly string[], folder: string) => {
    const good = await run(() => api('move', {server: id, paths: [...paths], to: folder}), 'Movido.')
    if (good) paths.forEach(one => carry(one, inside(folder, nameOf(one))))
    return good
  }
  async function add(folder: string, files: File[]) {
    if (!files.length) return
    const there = await api('files', {server: id, path: folder}).then(({files}) => files, () => []), same = files.filter(file => there.some(one => one.name === file.name))
    if (same.length && !await ask(same.length === 1 ? `Trocar ${same[0]!.name}?` : `Trocar ${same.length} arquivos?`, `Já existe um com esse nome ${whereIs(folder)}. O de agora some.`, 'Trocar')) return
    if (folder) setWork(id, work => unfolded(work, folder))
    send(id, folder, files)
  }
  const acts: Acts = {
    busy, ask: setAsking,
    zip: paths => run(() => api('zip', {server: id, paths}), 'O .zip está pronto.', 'Compactando...'),
    unzip: one => run(() => api('unzip', {server: id, path: one}), `Extraído ${whereIs(parentOf(one))}.`, 'Extraindo...'),
    twin: one => run(() => api('copy', {server: id, path: one}), 'Duplicado.', 'Duplicando...'),
    pick: folder => {
      into.current = folder
      input.current?.click()
    },
    drop: (event, folder) => {
      if ([...event.dataTransfer.items].some(item => item.webkitGetAsEntry()?.isDirectory)) return tell('Uma pasta não se envia assim: compacte num .zip, envie e extraia aqui.')
      void add(folder, [...event.dataTransfer.files])
    },
    move: async (paths, folder) => {
      const what = paths.length === 1 ? nameOf(paths[0]!) : `${paths.length} itens`
      if (await ask(`Mover ${what}?`, folder ? `Vai para a pasta ${folder}.` : 'Vai para a pasta do servidor.', 'Mover', false)) await place(paths, folder)
    },
    erase: async paths => {
      const what = paths.length === 1 ? nameOf(paths[0]!) : plural(paths.length, 'item', 'itens')
      const folders = paths.some(one => queries.getQueryData<{files: Entry[]}>(['files', {server: id, path: parentOf(one)}])?.files.some(({name, folder}) => folder && name === nameOf(one)))
      if (!await ask(`Apagar ${what}?`, folders ? `Tudo o que está dentro ${paths.length === 1 ? 'da pasta' : 'das pastas'} também some, e não volta mais.` : 'Não volta mais.', 'Apagar') || !await run(() => api('erase', {server: id, paths}), 'Apagado.')) return
      setWork(id, work => erased(work, paths))
      forget(id, paths)
      if (paths.some(one => isIn(path, one))) go(workOf(id).last, true)
    }
  }
  async function answer(asking: Asking, text: string) {
    if (asking.what === 'move') return await place(asking.paths, text) && setAsking(undefined)
    const from = asking.what === 'rename' ? asking.path : '', to = inside(asking.what === 'rename' ? parentOf(from) : asking.folder, text)
    if (!await run(() => asking.what === 'file' ? api('save', {server: id, path: to, text: ''}) : asking.what === 'folder' ? api('folder', {server: id, path: to}) : api('move', {server: id, paths: [from], to, rename: true}), asking.what === 'file' ? '' : asking.what === 'folder' ? 'Pasta criada.' : 'Nome mudado.')) return
    setAsking(undefined)
    if (asking.what === 'rename') carry(from, to)
    else if (asking.what === 'file') go(to)
    else setWork(id, work => unfolded(work, to))
  }

  //with room for the two, there is always a file in front if one is open
  if (!path && work.last && isWide()) return <Navigate to={fileAt(id, work.last)} replace/>
  const chosen = outermost(marked), clash = new Set(chosen.map(nameOf)).size < chosen.length, Whole = whole ? Minimize2 : Maximize2
  const expand = <Button small look="quiet" icon={Whole} title={whole ? 'Voltar ao tamanho normal' : 'Usar a tela toda'} onClick={() => setWhole(!whole)}/>
  /** Outside the list, a file let go would open in the place of the panel, or be written inside the open one. */
  const refuse = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files') || (event.target as Element).closest('[role=tree]')) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'none'
  }
  return <Split whole={whole} refuse={refuse} filled={!!path} side={<>
    <header className="flex h-12 flex-none items-center gap-0.5 pr-2 pl-4 max-md:h-14"><h2 className="mr-auto text-base">Arquivos</h2>
      <Button small look="quiet" icon={FilePlus} title="Novo arquivo" disabled={busy} onClick={() => setAsking({what: 'file', folder: aim.current})}/><Button small look="quiet" icon={FolderPlus} title="Nova pasta" disabled={busy} onClick={() => setAsking({what: 'folder', folder: aim.current})}/>
      <Button small look="quiet" icon={Upload} title="Enviar arquivos" onClick={() => acts.pick(aim.current)}/><Button small look="quiet" icon={ChevronsDownUp} title="Fechar todas as pastas" disabled={!work.folders.length} onClick={() => { aim.current = ''; setWork(id, work => ({...work, folders: []})) }}/></header>
    <Tree server={id} work={work} now={path} unsaved={unsaved} acts={acts} marked={marked} mark={mark} open={go} fold={(folder, away) => setWork(id, work => (away ? folded : unfolded)(work, folder))} aim={folder => { aim.current = folder }}/>
    {marked.length > 1 && <div className="m-2 mt-0 flex flex-none items-center rounded-field bg-raised py-1 pr-1 pl-3.5 text-md"><p className="mr-auto">{plural(marked.length, 'escolhido', 'escolhidos')}</p><Button small look="quiet" icon={FolderInput} title="Mover" disabled={busy} onClick={() => setAsking({what: 'move', paths: chosen})}/>
      <Button small look="quiet" icon={FileArchive} title={clash ? 'Dois com o mesmo nome não cabem num .zip' : 'Compactar num .zip'} disabled={busy || clash} onClick={() => acts.zip(chosen)}/><Button small look="quiet" className="text-red" icon={Trash2} title="Apagar" disabled={busy} onClick={() => acts.erase(chosen)}/><Button small look="quiet" icon={X} title="Não escolher nenhum" onClick={() => mark([])}/></div>}
    <Progress/>
    <input ref={input} type="file" multiple hidden onChange={event => { void add(into.current, [...event.target.files || []]); event.target.value = '' }}/></>}>
    {tabs.length > 0 && <Tabs tabs={tabs} now={path} unsaved={unsaved} show={go} close={close} back={() => go('')} saveAll={() => void keep(unsaved)}/>}
    {path ? <Opened key={path} server={id} path={path} aside={expand} busy={busy} save={() => void keep([path])} stays={() => workOf(id).tabs.includes(path)} folder={() => {
      setWork(id, work => unfolded(closed(work, [path]), path))
      go(isWide() ? workOf(id).last : '', true)
    }}/> : <div className="grid flex-1 content-center"><Empty icon={FileCode}>Escolha um arquivo ao lado para abrir.</Empty></div>}
    {asking && <Naming asking={asking} busy={busy} close={() => setAsking(undefined)} send={text => void answer(asking, text)}/>}
    {closing && <Leaving paths={closing.filter(one => unsaved.includes(one))} busy={busy} cancel={() => setClosing(undefined)} leave={() => { shut(closing); setClosing(undefined) }} keep={async () => {
      if (!await keep(closing.filter(one => unsaved.includes(one)))) return
      shut(closing)
      setClosing(undefined)
    }}/>}
  </Split>
}

/** Before closing what isn't saved. */
const Leaving = ({paths, busy, cancel, leave, keep}: {paths: string[], busy: boolean, cancel: () => void, leave: () => void, keep: () => void}) =>
  <Modal size="slim" title={paths.length === 1 ? `Salvar ${nameOf(paths[0]!)} antes de fechar?` : `Salvar ${paths.length} arquivos antes de fechar?`} close={cancel} foot={<><Button look="risky" disabled={busy} onClick={leave}>Fechar sem salvar</Button><Button look="main" disabled={busy} onClick={keep}>Salvar e fechar</Button></>}>
    <p>O que você mudou {paths.length === 1 ? 'nele' : 'neles'} ainda não foi salvo, e some se você fechar sem salvar.</p>{paths.length > 1 && <ul className="mt-3 text-ink">{paths.map(path => <li key={path} className="wrap-anywhere">{path}</li>)}</ul>}</Modal>

const WIDTH = 'files-width', NARROW = 200, LARGE = 520, kept = Number(localStorage.getItem(WIDTH)) || 270
/** The list and the open file side by side, with a line between them that is dragged. */
function Split({side, filled, whole, refuse, children}: {side: ReactNode, filled: boolean, whole: boolean, refuse: (event: DragEvent) => void, children: ReactNode}) {
  const [width, setWidth] = useState(kept), box = useRef<HTMLDivElement>(null)
  function resize(to: number) {
    const next = Math.round(Math.max(NARROW, Math.min(LARGE, to)))
    setWidth(next)
    localStorage.setItem(WIDTH, String(next))
  }
  const drag = (event: PointerEvent<HTMLElement>) => event.currentTarget.hasPointerCapture(event.pointerId) && resize(event.clientX - box.current!.getBoundingClientRect().left)
  const key = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowLeft' ? -16 : event.key === 'ArrowRight' ? 16 : 0
    if (step) resize(width + step)
  }
  return <div ref={box} onDragOverCapture={refuse} onDropCapture={refuse} style={{'--side': width + 'px'} as CSSProperties} className={cx('flex min-w-0 overflow-hidden bg-back', whole ? 'fixed inset-0 z-20' : 'min-h-0 flex-1 rounded-surface')}>
    <aside className={cx('flex min-w-0 flex-none flex-col bg-card max-md:w-full md:w-(--side)', filled && 'max-md:hidden')}>{side}</aside>
    <div role="separator" aria-orientation="vertical" aria-label="Largura da lista de arquivos" aria-valuenow={width} aria-valuemin={NARROW} aria-valuemax={LARGE} tabIndex={0} className="relative w-px flex-none cursor-col-resize touch-none bg-line transition-colors before:absolute before:-inset-x-1.5 before:inset-y-0 before:z-2 hover:bg-lit focus-visible:bg-ink focus-visible:outline-none active:bg-ink max-md:hidden"
      onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={drag} onKeyDown={key}/>
    <section className={cx('flex min-w-0 flex-1 flex-col', !filled && 'max-md:hidden')}>{children}</section></div>
}

/** The upload of now, in any server. */
function Progress() {
  const now = sending.use()
  return now && <div className="m-2 mt-0 flex flex-none items-center gap-2 rounded-field bg-raised py-2 pr-1.5 pl-3.5 text-md" role="status"><div className="min-w-0 flex-1"><p className="truncate">Enviando {now.name}</p><Meter className="my-1.5 h-1.5" part={now.sent} whole={now.size} label="Quanto já foi"/>
    <p className="text-sm text-faint">{now.waiting ? 'Sem conexão, tentando de novo' : <>{percent(now.sent, now.size)} de {bytes(now.size)}{now.left > 0 && `, faltam mais ${now.left}`}</>}</p></div><Button small look="quiet" icon={X} title="Cancelar o envio" onClick={cancel}/></div>
}
