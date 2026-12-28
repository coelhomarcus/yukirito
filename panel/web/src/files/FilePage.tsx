import {ArrowLeft, Copy, Download, FileDiff, FileX, Save, Search} from 'lucide-react'
import {lazy, Suspense, useMemo, useRef, useState, type ReactNode} from 'react'
import {Link, useParams} from 'react-router'
import {api, fileLink} from '../api/client'
import type {OpenedFile, Server} from '../api/types'
import {put, refresh, useWatch} from '../api/watch'
import {ask, Button, copy, Empty, Failed, Loading, Note, tell} from '../ui'
import {buttonLook} from '../ui/looks'
import {bytes, moment} from '../words'
import {changes} from './drafts'
import type {EditorHandle} from './Editor'
import {backTo, Trail} from './Files'

const Editor = lazy(() => import('./Editor'))
/** Why a file isn't edited here. */
const WHY = {link: 'É um atalho para outro lugar, e atalhos não se abrem.', large: 'É grande demais para editar aqui.', binary: 'Não é um arquivo de texto.'}

/** With two buttons on the phone, the name of the file goes above them. */
const TOP = 'flex min-h-10 flex-none flex-wrap items-center gap-2 max-md:has-[button+button]:*:[button]:flex-1 max-md:has-[button+button]:*:[h1]:basis-full'
/** A file open in the editor. */
export function FilePage({server}: {server: Server}) {
  const {'*': path = ''} = useParams()
  return <Shown key={path} server={server} path={path}/>
}

function Shown({server: {id, name}, path}: {server: Server, path: string}) {
  const {data, error} = useWatch('file', {server: id, path}, 15_000)
  const title = <h1 className="min-w-0 flex-1 [&>nav]:text-lg"><Trail server={id} name={name} path={path}/></h1>
  return <div className="flex h-[calc(100dvh-204px)] min-h-[460px] min-w-0 flex-col gap-3.5 max-md:h-[calc(100dvh-150px)] max-md:gap-2.5">{data?.text === undefined && <header className={TOP}>{title}</header>}
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : data.text === undefined ? <Empty icon={FileX}>{data.folder ? 'Isto é uma pasta.' : WHY[data.why || 'binary']}<span className="mt-4.5 flex justify-center gap-2"><Link className={buttonLook()} to={backTo(id, path)}><ArrowLeft size={18} aria-hidden/>Voltar</Link>{!data.folder && data.why !== 'link' && <a className={buttonLook({look: 'main'})} href={fileLink(id, path)} download><Download size={18} aria-hidden/>Baixar, {bytes(data.size)}</a>}</span></Empty>
      : <Opened title={title} server={id} path={path} now={{...data, text: data.text, version: data.version!}}/>}</div>
}

/** The file and what was typed in it arrive together: when saving, one takes the place of the other without touching the editor. */
function Opened({title, server, path, now}: {title: ReactNode, server: string, path: string, now: OpenedFile & {text: string, version: string}}) {
  const key = server + '/' + path, draft = changes.use()[key], saved = useMemo(() => now.text.replace(/\r\n?/g, '\n'), [now.text])
  const [comparing, setComparing] = useState(false), [busy, setBusy] = useState(false), [failed, setFailed] = useState(''), editor = useRef<EditorHandle>(null)
  const text = draft?.text ?? saved, moved = !!draft && draft.version !== now.version
  /** Keeps what was typed, or forgets it if it is again what is saved. */
  function change(text: string) {
    setFailed('')
    changes.set(key, text === saved ? undefined : {text, version: changes.get(key)?.version || now.version})
  }
  async function save() {
    const sent = changes.get(key)
    if (!sent) return
    setBusy(true)
    setFailed('')
    try {
      const next = await api('save', {server, path, text: now.text.includes('\r\n') ? sent.text.replaceAll('\n', '\r\n') : sent.text, version: sent.version})
      await put(['file', {server, path}], next) //before forgetting what was typed, so that the old text doesn't come back for an instant
      const later = changes.get(key) //what was typed while saving is still to be saved, now on top of the new version
      changes.set(key, later === sent || !later ? undefined : {text: later.text, version: next.version!})
      void refresh('files')
      tell('Salvo.', true)
    } catch (e) {
      setFailed((e as Error).message)
    }
    setBusy(false)
  }
  return <>
    <header className={TOP}>{title}
      {draft && <Button disabled={busy} onClick={async () => {
        if (!await ask('Descartar o que você digitou?', 'O arquivo volta a ser o último salvo.', 'Descartar')) return
        setFailed('')
        changes.set(key)
      }}>Descartar</Button>}
      <Button look="main" icon={Save} disabled={busy || !draft} onClick={save}>Salvar</Button></header>
    {moved && <Note tone="bad" className="flex-none" role="status">Este arquivo mudou por fora enquanto você editava. Copie o que digitou e descarte para ver a versão nova.</Note>}
    {failed && <Note tone="bad" className="flex-none" role="alert">{failed}</Note>}
    <div className="editor flex min-h-0 flex-1 flex-col overflow-hidden rounded-surface bg-back">
      <div className="flex flex-none items-center gap-1 border-b border-line bg-card px-2.5 py-[9px]">
        <Button small look="quiet" icon={Search} onClick={() => editor.current?.find()}>Procurar</Button>
        {(draft || comparing) && <Button small className="aria-pressed:bg-lit aria-pressed:text-ink" look="quiet" icon={FileDiff} aria-pressed={comparing} onClick={() => setComparing(!comparing)}>Ver mudanças</Button>}
        <span className="ml-auto flex items-center gap-0.5"><small className="mr-2.5 text-[13.5px] text-faint max-md:hidden">{draft ? 'Mudanças não salvas' : `${bytes(now.size)}, mudado em ${moment(now.modified)}`}</small><Button small look="quiet" icon={Copy} title="Copiar o texto" onClick={() => copy(text, 'Texto copiado.')}/><a className={buttonLook({look: 'quiet', small: true, icon: true})} href={fileLink(server, path)} download data-tip="Baixar" aria-label="Baixar"><Download size={16} aria-hidden/></a></span></div>
      <Suspense fallback={<Loading/>}><Editor ref={editor} path={path} text={text} original={comparing ? saved : undefined} change={change} save={() => { if (!busy) void save() }}/></Suspense>
    </div>
  </>
}
