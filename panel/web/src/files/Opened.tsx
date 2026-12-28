import {ChevronRight, Copy, Download, FileDiff, FileX, Save, Search, Undo2} from 'lucide-react'
import {Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode} from 'react'
import {fileLink} from '../api/client'
import type {OpenedFile} from '../api/types'
import {useWatch} from '../api/watch'
import {ask, Button, copy, Empty, Failed, Loading, Note} from '../ui'
import {buttonLook, cx} from '../ui/looks'
import {bytes, moment, plural} from '../words'
import {changes, keyOf} from './drafts'
import type {Cursor, EditorHandle} from './Editor'
import {languageName} from './place'

const Editor = lazy(() => import('./Editor'))
/** Why a file isn't edited here. */
const WHY = {link: 'É um atalho para outro lugar, e atalhos não se abrem.', large: 'É grande demais para editar aqui.', binary: 'Não é um arquivo de texto.'}

interface Props {
  server: string
  path: string
  /** Something of the window around it, at the end of the buttons. */
  aside: ReactNode
  busy: boolean
  save: () => void
  stays: () => boolean
  /** It is a folder, which opens in the list. */
  folder: () => void
}
/** The file in front, with where it is, what can be done with it and how it is. */
export function Opened(props: Props) {
  const {server, path, aside, folder} = props, {data, error} = useWatch('file', {server, path}, 15_000), isFolder = !!data?.folder
  useEffect(() => { if (isFolder) folder() }, [isFolder])
  if (data?.text !== undefined) return <Text {...props} now={{...data, text: data.text, version: data.version!}}/>
  return <><Bar path={path}>{aside}</Bar><div className="grid min-h-0 flex-1 content-center overflow-y-auto">{!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : isFolder ? <Loading/>
    : <Empty icon={FileX}>{WHY[data.why || 'binary']}{data.why !== 'link' && <span className="mt-4.5 block"><a className={buttonLook({look: 'main'})} href={fileLink(server, path)} download><Download size={18} aria-hidden/>Baixar, {bytes(data.size)}</a></span>}</Empty>}</div></>
}

const Bar = ({path, children}: {path: string, children: ReactNode}) => <div className="flex min-h-12 flex-none flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-card py-1.5 pr-2 pl-4">
  <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1 text-md wrap-anywhere text-faint max-md:basis-full">{path.split('/').map((part, i, parts) => <Fragment key={i}>{i > 0 && <ChevronRight className="flex-none" size={14} aria-hidden/>}<span className={i === parts.length - 1 ? 'text-ink' : undefined}>{part}</span></Fragment>)}</p>
  <div className="ml-auto flex items-center gap-1">{children}</div></div>

/** The file and what was typed in it arrive together: when saving, one takes the place of the other without touching the editor. */
function Text({server, path, now, aside, busy, save, stays}: Props & {now: OpenedFile & {text: string, version: string}}) {
  const key = keyOf(server, path), draft = changes.use()[key], saved = useMemo(() => now.text.replace(/\r\n?/g, '\n'), [now.text]), windows = now.text.includes('\r\n')
  const [comparing, setComparing] = useState(false), [cursor, setCursor] = useState<Cursor>(), editor = useRef<EditorHandle>(null), text = draft?.text ?? saved, moved = !!draft && draft.version !== now.version
  /** Keeps what was typed, or forgets it if it is again what is saved. */
  const change = (text: string) => changes.set(key, text === saved ? undefined : {text, windows, version: changes.get(key)?.version || now.version})
  const discard = async () => await ask('Descartar o que você digitou?', 'O arquivo volta a ser o último salvo.', 'Descartar') && changes.set(key)
  return <>
    <Bar path={path}>
      {(draft || comparing) && <Button small className="aria-pressed:bg-lit aria-pressed:text-ink" look="quiet" icon={FileDiff} title="Ver o que mudou" aria-pressed={comparing} onClick={() => setComparing(!comparing)}/>}
      <Button small look="quiet" icon={Search} title="Procurar no arquivo" onClick={() => editor.current?.find()}/>{/* on the phone, saving takes the place of these two */}<Button small look="quiet" className={cx(draft && 'max-md:hidden')} icon={Copy} title="Copiar o texto" onClick={() => copy(text, 'Texto copiado.')}/>
      <a className={cx(buttonLook({look: 'quiet', small: true, icon: true}), draft && 'max-md:hidden')} href={fileLink(server, path)} download data-tip="Baixar" aria-label="Baixar"><Download size={16} aria-hidden/></a>{aside}
      {draft && <><Button small look="quiet" className="md:hidden" icon={Undo2} title="Descartar o que mudou" disabled={busy} onClick={discard}/><Button small className="ml-1 max-md:hidden" disabled={busy} onClick={discard}>Descartar</Button><Button small look="main" icon={Save} disabled={busy} onClick={save}>Salvar</Button></>}</Bar>
    {moved && <Note tone="bad" className="m-2 flex-none" role="status">Este arquivo mudou por fora enquanto você editava. Copie o que digitou e descarte para ver a versão nova.</Note>}
    <div className="editor flex min-h-0 flex-1 flex-col"><Suspense fallback={<Loading/>}><Editor ref={editor} id={key} path={path} text={text} original={comparing ? saved : undefined} change={change} save={save} moved={setCursor} stays={stays}/></Suspense></div>
    <footer className="flex min-h-8 flex-none items-center gap-x-4.5 overflow-hidden border-t border-line bg-card px-4 text-sm whitespace-nowrap text-faint">
      {draft ? <span className="flex items-center gap-2 text-yellow" role="status"><i className="size-2 rounded-full bg-yellow" aria-hidden/>{busy ? 'Salvando...' : 'Falta salvar'}</span> : <span role="status">Salvo<span className="max-md:hidden">, mudado em {moment(now.modified)}</span></span>}
      {cursor && <span className="ml-auto">Linha {cursor.line}, coluna {cursor.column}{cursor.chosen > 0 && <span className="max-md:hidden"> ({plural(cursor.chosen, 'letra escolhida', 'letras escolhidas')})</span>}</span>}
      <span className="max-lg:hidden" data-tip={windows ? 'As linhas terminam como no Windows' : 'As linhas terminam como no Linux'}>{windows ? 'CRLF' : 'LF'}</span><span>{languageName(path)}</span><span className="max-md:hidden">{bytes(now.size)}</span></footer>
  </>
}
