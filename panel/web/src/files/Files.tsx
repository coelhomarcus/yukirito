import {Copy, CornerUpLeft, Download, FileArchive, FilePlus, FolderInput, FolderOpen, FolderPlus, PackageOpen, Pencil, Trash2, Upload, X} from 'lucide-react'
import {Fragment, useRef, useState, type DragEvent, type FormEvent} from 'react'
import {Link, useNavigate, useParams} from 'react-router'
import {serverPath} from '../address'
import {api, fileLink} from '../api/client'
import type {Entry, Server} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {ask, attempt, Block, Button, Choice, Empty, Failed, Field, Heading, Hint, Input, Loading, Modal, More, Note, Since, tell, tellWaiting} from '../ui'
import {Meter} from '../ui/Gauge'
import {cx, DIVIDED, PENDING} from '../ui/looks'
import {bytes, moment, percent, plural} from '../words'
import {iconFor} from './icons'
import {cleaned, inside, isZip, mistakeIn, parentOf, sorted} from './place'
import {cancel, send, sending} from './uploads'

export const folderLink = (server: string, path: string) => serverPath(server, 'arquivos' + (path && '/' + path))
const editor = (server: string, path: string) => serverPath(server, 'editar/' + path)

/** What the open window does. */
type Asking = {what: 'file'} | {what: 'folder'} | {what: 'rename', name: string} | {what: 'move', names: string[]}

/** The files of a server, one folder at a time. */
export function Files({server: {id, name: called}}: {server: Server}) {
  const {'*': path = ''} = useParams(), navigate = useNavigate(), {data, error, isPlaceholderData} = useWatch('files', {server: id, path}, 10_000), files = data && !isPlaceholderData ? sorted(data.files) : undefined
  const [marked, mark] = useState<{at: string, names: string[]}>({at: path, names: []}), [asking, setAsking] = useState<Asking>(), [busy, setBusy] = useState(false), [over, setOver] = useState(false), input = useRef<HTMLInputElement>(null)
  const chosen = marked.at === path && files ? marked.names.filter(name => files.some(one => one.name === name)) : [], choose = (names: string[]) => mark({at: path, names}), full = (names: string[]) => names.map(name => inside(path, name))

  async function work(action: () => Promise<unknown>, done: string, waiting = '') {
    setBusy(true)
    if (waiting) tellWaiting(waiting)
    const good = await attempt(action, done)
    if (good) choose([])
    await refresh('files')
    setBusy(false)
    return good
  }
  const zip = (names: string[]) => work(() => api('zip', {server: id, paths: full(names)}), 'O .zip está pronto.', 'Compactando...')
  async function erase(names: string[]) {
    const what = names.length === 1 ? names[0]! : plural(names.length, 'item', 'itens'), folders = files?.some(one => one.folder && names.includes(one.name))
    if (await ask(`Apagar ${what}?`, folders ? 'Tudo o que está dentro das pastas também some, e não volta mais.' : 'Não volta mais.', 'Apagar')) await work(() => api('erase', {server: id, paths: full(names)}), 'Apagado.')
  }
  async function add(added: File[]) {
    const same = added.filter(file => files?.some(one => one.name === file.name))
    if (added.length && (!same.length || await ask(same.length === 1 ? `Trocar ${same[0]!.name}?` : `Trocar ${same.length} arquivos?`, 'Já existe um com esse nome nesta pasta. O de agora some.', 'Trocar'))) send(id, path, added)
  }
  function drop(event: DragEvent) {
    event.preventDefault()
    setOver(false)
    const items = [...event.dataTransfer.items], folders = items.some(item => item.webkitGetAsEntry()?.isDirectory)
    if (folders) return tell('Uma pasta não se envia assim: compacte num .zip, envie e extraia aqui.')
    void add([...event.dataTransfer.files])
  }
  async function answer(asking: Asking, text: string) {
    const to = inside(path, text)
    const good = asking.what === 'file' ? await work(() => api('save', {server: id, path: to, text: ''}), '') : asking.what === 'folder' ? await work(() => api('folder', {server: id, path: to}), 'Pasta criada.')
      : asking.what === 'rename' ? await work(() => api('move', {server: id, paths: full([asking.name]), to, rename: true}), 'Nome mudado.') : await work(() => api('move', {server: id, paths: full(asking.names), to: cleaned(text)}), 'Movido.')
    if (good) setAsking(undefined)
    if (good && asking.what === 'file') navigate(editor(id, to))
  }
  return <div className={cx('rounded-surface outline-2 outline-offset-12 transition-[outline-color]', over ? 'outline-ink' : 'outline-transparent')} onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setOver(true) } }} onDragLeave={event => event.currentTarget.contains(event.relatedTarget as Node) || setOver(false)} onDrop={drop}>
    <Heading part title="Arquivos"><Button icon={FolderPlus} disabled={busy || !files} onClick={() => setAsking({what: 'folder'})}>Nova pasta</Button><Button icon={Upload} disabled={!files} onClick={() => input.current?.click()}>Enviar</Button><Button look="main" icon={FilePlus} disabled={busy || !files} onClick={() => setAsking({what: 'file'})}>Novo arquivo</Button></Heading>
    <input ref={input} type="file" multiple hidden onChange={event => { void add([...event.target.files || []]); event.target.value = '' }}/>
    <Progress/>
    {!files ? error ? <><p><Button className="-mt-2 mb-2.5 -ml-4.5" look="quiet" icon={CornerUpLeft} onClick={() => navigate(folderLink(id, ''))}>Ir para o começo</Button></p><Failed>{error.message}</Failed></> : <Loading/>
      : <Block title={<Trail server={id} name={called} path={path}/>} note={files.length > 0 && plural(files.length, 'item', 'itens')} flush>
        {!files.length ? <Empty icon={FolderOpen}>Não há nada nesta pasta. Arraste arquivos para cá, ou use Enviar.</Empty>
          : <ul>{files.map(file => <Row key={file.name} server={id} path={inside(path, file.name)} file={file} busy={busy} chosen={chosen.includes(file.name)} toggle={() => choose(chosen.includes(file.name) ? chosen.filter(one => one !== file.name) : [...chosen, file.name])}
            rename={() => setAsking({what: 'rename', name: file.name})} move={() => setAsking({what: 'move', names: [file.name]})} zip={() => zip([file.name])} erase={() => erase([file.name])}
            copy={() => work(() => api('copy', {server: id, path: inside(path, file.name)}), 'Copiado.', 'Copiando...')} unzip={() => work(() => api('unzip', {server: id, path: inside(path, file.name)}), 'Extraído nesta pasta.', 'Extraindo...')}/>)}</ul>}</Block>}
    {chosen.length > 0 && <div className={cx(PENDING, 'max-md:gap-1 max-md:pl-4')} data-pending><p className="mr-3.5 max-md:mr-auto max-md:text-md">{chosen.length}<span className="max-md:hidden"> {chosen.length === 1 ? 'escolhido' : 'escolhidos'}</span></p><Button small className={ACT} icon={FolderInput} disabled={busy} onClick={() => setAsking({what: 'move', names: chosen})}>Mover</Button><Button small className={ACT} icon={FileArchive} disabled={busy} onClick={() => zip(chosen)}>Compactar</Button>
      <Button small className={ACT} look="risky" icon={Trash2} disabled={busy} onClick={() => erase(chosen)}>Apagar</Button><Button small look="quiet" icon={X} title="Não escolher nenhum" onClick={() => choose([])}/></div>}
    {asking && <Ask asking={asking} path={path} files={files || []} busy={busy} close={() => setAsking(undefined)} send={text => answer(asking, text)}/>}
  </div>
}

const BACK = 'text-soft transition-colors hover:text-ink'
/** With three buttons next to it, on the phone the text only fits without the icons. */
const ACT = 'bg-white/8 max-md:px-[11px] max-md:[&>svg]:hidden'
/** Where one is, with each folder to go back to it. */
export function Trail({server, name, path}: {server: string, name: string, path: string}) {
  const parts = path ? path.split('/') : []
  return <nav className="flex flex-wrap gap-1.5 text-base font-normal tracking-normal wrap-anywhere text-faint" aria-label="Pasta">{parts.length ? <Link className={BACK} to={folderLink(server, '')}>{name}</Link> : <b className="text-ink">{name}</b>}{parts.map((part, i) => <Fragment key={i}>/{i === parts.length - 1 ? <b className="text-ink">{part}</b> : <Link className={BACK} to={folderLink(server, parts.slice(0, i + 1).join('/'))}>{part}</Link>}</Fragment>)}</nav>
}

/** The box to pick and the menu stay out of the link. */
const LINE = '-mr-bleed flex min-h-13 min-w-0 flex-1 items-center gap-3.5 rounded-[14px] py-1.5 pr-[calc(var(--bleed)+36px)] pl-bleed transition-colors hover:bg-white/4 focus-visible:-outline-offset-2', FACT = 'flex-none text-right text-md text-faint tabular-nums'
function Row({server, path, file, busy, chosen, toggle, rename, move, copy, zip, unzip, erase}: {server: string, path: string, file: Entry, busy: boolean, chosen: boolean} & Record<'toggle' | 'rename' | 'move' | 'copy' | 'zip' | 'unzip' | 'erase', () => void>) {
  const {name, folder, link: isLink, size, modified} = file, Icon = iconFor(file)
  const words = <><Icon className={cx('flex-none', folder ? 'fill-white/14 text-ink' : 'text-faint')} size={19} aria-hidden/><b className="min-w-0 flex-1 wrap-anywhere">{name}{isLink && <small className="font-normal text-faint"> atalho</small>}</b><span className={cx(FACT, 'md:w-[110px]')}>{!folder && bytes(size)}</span><span className={cx(FACT, 'w-[180px] whitespace-nowrap max-md:hidden')} title={moment(modified)}><Since at={modified}/></span></>
  return <li className={cx(DIVIDED, 'relative flex items-center gap-1 has-data-open:z-3')}><input type="checkbox" className="m-0 size-4.5 flex-none cursor-pointer accent-ink max-md:size-5.5" checked={chosen} aria-label={'Escolher ' + name} onChange={toggle}/>
    {isLink ? <span className={LINE}>{words}</span> : <Link className={LINE} to={folder ? folderLink(server, path) : editor(server, path)}>{words}</Link>}
    <More className="absolute top-1/2 -right-[11px] -translate-y-1/2" title={'Mais de ' + name}><Choice icon={Pencil} disabled={busy} onClick={rename}>Mudar o nome</Choice><Choice icon={FolderInput} disabled={busy} onClick={move}>Mover</Choice>
      {!isLink && <Choice icon={Copy} disabled={busy} onClick={copy}>Copiar</Choice>}
      {!isLink && isZip(name) && <Choice icon={PackageOpen} disabled={busy} onClick={unzip}>Extrair aqui</Choice>}
      {!isLink && !isZip(name) && <Choice icon={FileArchive} disabled={busy} onClick={zip}>Compactar</Choice>}
      {!isLink && !folder && <Choice icon={Download} href={fileLink(server, path)}>Baixar</Choice>}
      <Choice icon={Trash2} bad disabled={busy} onClick={erase}>Apagar</Choice></More></li>
}

/** The upload of now, in any server. */
function Progress() {
  const now = sending.use()
  return now && <Note icon={Upload} role="status" act={<Button onClick={cancel}>Cancelar</Button>}><p>Enviando {now.name}{now.left > 0 && `, faltam mais ${now.left}`} <span className="text-faint">{percent(now.sent, now.size)} de {bytes(now.size)}</span></p><Meter className="mt-1.5 h-1.5" part={now.sent} whole={now.size} label="Quanto já foi"/></Note>
}

/** The window for the name of something, or for where it goes. */
function Ask({asking, path, files, busy, send, close}: {asking: Asking, path: string, files: Entry[], busy: boolean, send: (text: string) => void, close: () => void}) {
  const {what} = asking, own = asking.what === 'rename' ? asking.name : '', [text, type] = useState(what === 'move' ? '/' + path : own), [tried, setTried] = useState(false)
  const mistake = what === 'move' ? cleaned(text) === path ? 'Já está nesta pasta.' : '' : text.trim() === own && own ? 'É o nome de agora.' : mistakeIn(text.trim(), files, own)
  const [title, verb, label, hint] = asking.what === 'file' ? ['Novo arquivo', 'Criar e abrir', 'Nome', 'Com o final dele, como .yml ou .txt.'] : asking.what === 'folder' ? ['Nova pasta', 'Criar pasta', 'Nome'] : asking.what === 'rename' ? ['Mudar o nome', 'Mudar o nome', 'Nome']
    : [asking.names.length === 1 ? 'Mover ' + asking.names[0] : `Mover ${asking.names.length} itens`, 'Mover', 'Para a pasta', 'A partir do começo do servidor. Uma pasta que não existe é criada.']
  function submit(event: FormEvent) {
    event.preventDefault()
    setTried(true)
    if (!mistake) send(what === 'move' ? text : text.trim())
  }
  return <Modal size="slim" title={title} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button type="submit" form="naming" look="main" disabled={busy}>{verb}</Button></>}>
    <form id="naming" onSubmit={submit}><Field label={label!} hint={hint}><Input autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} aria-invalid={tried && !!mistake} value={text} onChange={event => type(event.target.value)}/>{tried && mistake && <Hint bad>{mistake}</Hint>}</Field></form></Modal>
}

/** Goes back to the folder of a file. */
export const backTo = (server: string, path: string) => folderLink(server, parentOf(path))
