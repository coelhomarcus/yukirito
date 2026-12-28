import {ArrowLeft, Copy, Download, FileDiff, FileX, Save, Search} from 'lucide-react'
import {lazy, Suspense, useMemo, useRef, useState, type ReactNode} from 'react'
import {api, fileLink} from '../api/client'
import type {OpenedFile, Server} from '../api/types'
import {put, refresh, useWatch} from '../api/watch'
import {ask, Button, copy, Empty, Failed, Loading, tell} from '../ui'
import {bytes, moment} from '../words'
import {changes} from './drafts'
import type {EditorHandle} from './Editor'
import {backTo, Trail} from './Files'
import './files.css'

const Editor = lazy(() => import('./Editor'))
/** Why a file isn't edited here. */
const WHY = {link: 'É um atalho para outro lugar, e atalhos não se abrem.', large: 'É grande demais para editar aqui.', binary: 'Não é um arquivo de texto.'}

/** A file open in the editor. */
export function FilePage({server: {id, name}, path}: {server: Server, path: string}) {
  const {data, error} = useWatch('file', {server: id, path}, 15_000)
  const title = <h1><Trail server={id} name={name} path={path}/></h1>
  return <div className="file">{data?.text === undefined && <header>{title}</header>}
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : data.text === undefined ? <Empty icon={FileX}>{data.folder ? 'Isto é uma pasta.' : WHY[data.why || 'binary']}<span className="buttons"><a className="button" href={backTo(id, path)}><ArrowLeft size={18} aria-hidden/>Voltar</a>{!data.folder && data.why !== 'link' && <a className="button main" href={fileLink(id, path)} download><Download size={18} aria-hidden/>Baixar, {bytes(data.size)}</a>}</span></Empty>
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
    <header>{title}
      {draft && <Button disabled={busy} onClick={async () => {
        if (!await ask('Descartar o que você digitou?', 'O arquivo volta a ser o último salvo.', 'Descartar')) return
        setFailed('')
        changes.set(key)
      }}>Descartar</Button>}
      <Button look="main" icon={Save} disabled={busy || !draft} onClick={save}>Salvar</Button></header>
    {moved && <p className="note bad" role="status">Este arquivo mudou por fora enquanto você editava. Copie o que digitou e descarte para ver a versão nova.</p>}
    {failed && <p className="note bad" role="alert">{failed}</p>}
    <div className="editor">
      <div className="tools">
        <Button small look="quiet" icon={Search} onClick={() => editor.current?.find()}>Procurar</Button>
        {(draft || comparing) && <Button small look="quiet" icon={FileDiff} aria-pressed={comparing} onClick={() => setComparing(!comparing)}>Ver mudanças</Button>}
        <span className="right"><small>{draft ? 'Mudanças não salvas' : `${bytes(now.size)}, mudado em ${moment(now.modified)}`}</small><Button small look="quiet" icon={Copy} title="Copiar o texto" onClick={() => copy(text, 'Texto copiado.')}/><a className="button quiet small icon" href={fileLink(server, path)} download data-tip="Baixar" aria-label="Baixar"><Download size={16} aria-hidden/></a></span></div>
      <Suspense fallback={<Loading/>}><Editor ref={editor} path={path} text={text} original={comparing ? saved : undefined} change={change} save={() => { if (!busy) void save() }}/></Suspense>
    </div>
  </>
}
