import {Copy, CornerUpLeft, Download, FileArchive, FilePlus, FileText, Folder, FolderInput, FolderOpen, FolderPlus, Link2, PackageOpen, Pencil, Trash2, Upload, X} from 'lucide-react'
import {Fragment, useRef, useState, type DragEvent, type FormEvent} from 'react'
import {go, link} from '../address'
import {api, fileLink} from '../api/client'
import type {Entry, Server} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {ask, attempt, Block, Button, Empty, Failed, Field, Heading, Input, Loading, Modal, More, Since, tell, tellWaiting} from '../ui'
import {Meter} from '../ui/Gauge'
import {bytes, moment, percent, plural} from '../words'
import {cleaned, inside, isZip, mistakeIn, parentOf, sorted} from './place'
import {cancel, send, sending} from './uploads'
import './files.css'

export const folderLink = (server: string, path: string) => link('servidor', `${server}/arquivos${path && '/' + path}`)
const editor = (server: string, path: string) => `${server}/editar/${path}`

/** O que a janela aberta faz. */
type Asking = {what: 'file'} | {what: 'folder'} | {what: 'rename', name: string} | {what: 'move', names: string[]}

/** Os arquivos de um servidor, uma pasta de cada vez. */
export function Files({server: {id, name: called}, path}: {server: Server, path: string}) {
  const {data, error, isPlaceholderData} = useWatch('files', {server: id, path}, 10_000), files = data && !isPlaceholderData ? sorted(data.files) : undefined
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
    if (good && asking.what === 'file') go('servidor', editor(id, to))
  }
  return <div className={'files' + (over ? ' over' : '')} onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setOver(true) } }} onDragLeave={event => event.currentTarget.contains(event.relatedTarget as Node) || setOver(false)} onDrop={drop}>
    <Heading title="Arquivos"><Button icon={FolderPlus} disabled={busy || !files} onClick={() => setAsking({what: 'folder'})}>Nova pasta</Button><Button icon={Upload} disabled={!files} onClick={() => input.current?.click()}>Enviar</Button><Button look="main" icon={FilePlus} disabled={busy || !files} onClick={() => setAsking({what: 'file'})}>Novo arquivo</Button></Heading>
    <input ref={input} type="file" multiple hidden onChange={event => { void add([...event.target.files || []]); event.target.value = '' }}/>
    <Progress/>
    {!files ? error ? <><p><Button className="back-to" look="quiet" icon={CornerUpLeft} onClick={() => go('servidor', id + '/arquivos')}>Ir para o começo</Button></p><Failed>{error.message}</Failed></> : <Loading/>
      : <Block title={<Trail server={id} name={called} path={path}/>} note={files.length > 0 && plural(files.length, 'item', 'itens')} flush>
        {!files.length ? <Empty icon={FolderOpen}>Não há nada nesta pasta. Arraste arquivos para cá, ou use Enviar.</Empty>
          : <ul className="rows">{files.map(file => <Row key={file.name} server={id} path={inside(path, file.name)} file={file} busy={busy} chosen={chosen.includes(file.name)} toggle={() => choose(chosen.includes(file.name) ? chosen.filter(one => one !== file.name) : [...chosen, file.name])}
            rename={() => setAsking({what: 'rename', name: file.name})} move={() => setAsking({what: 'move', names: [file.name]})} zip={() => zip([file.name])} erase={() => erase([file.name])}
            copy={() => work(() => api('copy', {server: id, path: inside(path, file.name)}), 'Copiado.', 'Copiando...')} unzip={() => work(() => api('unzip', {server: id, path: inside(path, file.name)}), 'Extraído nesta pasta.', 'Extraindo...')}/>)}</ul>}</Block>}
    {chosen.length > 0 && <div className="pending"><p>{chosen.length}<span> {chosen.length === 1 ? 'escolhido' : 'escolhidos'}</span></p><Button small icon={FolderInput} disabled={busy} onClick={() => setAsking({what: 'move', names: chosen})}>Mover</Button><Button small icon={FileArchive} disabled={busy} onClick={() => zip(chosen)}>Compactar</Button>
      <Button small look="risky" icon={Trash2} disabled={busy} onClick={() => erase(chosen)}>Apagar</Button><Button small look="quiet" icon={X} title="Não escolher nenhum" onClick={() => choose([])}/></div>}
    {asking && <Ask asking={asking} path={path} files={files || []} busy={busy} close={() => setAsking(undefined)} send={text => answer(asking, text)}/>}
  </div>
}

/** Onde se está, com cada pasta para voltar a ela. */
export function Trail({server, name, path}: {server: string, name: string, path: string}) {
  const parts = path ? path.split('/') : []
  return <nav className="trail" aria-label="Pasta">{parts.length ? <a href={folderLink(server, '')}>{name}</a> : <span>{name}</span>}{parts.map((part, i) => <Fragment key={i}>/{i === parts.length - 1 ? <span>{part}</span> : <a href={folderLink(server, parts.slice(0, i + 1).join('/'))}>{part}</a>}</Fragment>)}</nav>
}

function Row({server, path, file, busy, chosen, toggle, rename, move, copy, zip, unzip, erase}: {server: string, path: string, file: Entry, busy: boolean, chosen: boolean} & Record<'toggle' | 'rename' | 'move' | 'copy' | 'zip' | 'unzip' | 'erase', () => void>) {
  const {name, folder, link: isLink, size, modified} = file, Icon = isLink ? Link2 : folder ? Folder : isZip(name) ? FileArchive : FileText
  const words = <><Icon size={18} aria-hidden/><b>{name}{isLink && <small> atalho</small>}</b><span className="size">{!folder && bytes(size)}</span><span className="when" title={moment(modified)}><Since at={modified}/></span></>
  return <li className="with-menu"><input type="checkbox" className="check" checked={chosen} aria-label={'Escolher ' + name} onChange={toggle}/>
    {isLink ? <span className="file-row">{words}</span> : <a className="file-row" href={folder ? folderLink(server, path) : link('servidor', editor(server, path))}>{words}</a>}
    <More title={'Mais de ' + name}><button type="button" disabled={busy} onClick={rename}><Pencil size={17} aria-hidden/>Mudar o nome</button><button type="button" disabled={busy} onClick={move}><FolderInput size={17} aria-hidden/>Mover</button>
      {!isLink && <button type="button" disabled={busy} onClick={copy}><Copy size={17} aria-hidden/>Copiar</button>}
      {!isLink && isZip(name) && <button type="button" disabled={busy} onClick={unzip}><PackageOpen size={17} aria-hidden/>Extrair aqui</button>}
      {!isLink && !isZip(name) && <button type="button" disabled={busy} onClick={zip}><FileArchive size={17} aria-hidden/>Compactar</button>}
      {!isLink && !folder && <a href={fileLink(server, path)} download><Download size={17} aria-hidden/>Baixar</a>}
      <button type="button" className="bad" disabled={busy} onClick={erase}><Trash2 size={17} aria-hidden/>Apagar</button></More></li>
}

/** O envio de agora, em qualquer servidor. */
function Progress() {
  const now = sending.use()
  return now && <div className="note sending" role="status"><Upload size={20} aria-hidden/><div><p>Enviando {now.name}{now.left > 0 && `, faltam mais ${now.left}`} <span className="faint">{percent(now.sent, now.size)} de {bytes(now.size)}</span></p><Meter part={now.sent} whole={now.size} label="Quanto já foi"/></div><Button onClick={cancel}>Cancelar</Button></div>
}

/** A janela do nome de algo, ou de para onde vai. */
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
  return <Modal className="slim" title={title} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button type="submit" form="naming" look="main" disabled={busy}>{verb}</Button></>}>
    <form id="naming" onSubmit={submit}><Field label={label!} hint={hint}><Input autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} aria-invalid={tried && !!mistake} value={text} onChange={event => type(event.target.value)}/>{tried && mistake && <small className="bad" role="alert">{mistake}</small>}</Field></form></Modal>
}

/** Volta para a pasta de um arquivo. */
export const backTo = (server: string, path: string) => folderLink(server, parentOf(path))
