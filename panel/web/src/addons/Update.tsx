// What a newer version brings, seen before it is installed.
import {useState, type ReactNode} from 'react'
import type {Addon, Server} from '../api/types'
import {useWatch} from '../api/watch'
import {isRunning} from '../state'
import {Button, Loading, Modal, Tag} from '../ui'
import {ADVANCED, Opens} from '../ui/Advanced'
import {DIVIDED} from '../ui/looks'
import {moment, plural} from '../words'
import {Markdown} from './Description'
import {about, RELEASES} from './parts'

/** What changed in each version since the one that is there, newest first. @param file of the plugin or mod, or none for the modpack @param release the one it would go to */
export function Changes({server, file, release, packs}: {server: string, file?: string, release: string, packs?: boolean}) {
  const {data, error} = useWatch('changes', {server, release, ...file && {file}, ...about(packs)}, 3_600_000)
  if (!data) return error ? <p className="text-red">{error.message}</p> : <Loading/>
  return <><ul>{data.changes.map(({version, type, at, text}) => <li key={version + at} className={DIVIDED + ' py-4 first:pt-0'}>
      <h3 className="mb-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-ink">{version}{type !== 'release' && <Tag tone="busy">{RELEASES[type]}, em teste</Tag>}<span className="text-md text-faint">{moment(at)}</span></h3>
      {text.trim() ? <Markdown text={text}/> : <p className="text-faint">Quem fez não disse o que mudou.</p>}</li>)}</ul>
    {data.more && <p className="mt-4 text-faint">E mais {plural(data.more, 'versão antiga', 'versões antigas')}.</p>}</>
}

/** Something long that is only asked for when it is opened. */
export function Unfold({name, className = '', children}: {name: ReactNode, className?: string, children: ReactNode}) {
  const [open, setOpen] = useState(false)
  return <details className={ADVANCED + ' ' + className} onToggle={event => setOpen(event.currentTarget.open)}><summary><Opens/>{name}</summary>{open && children}</details>
}

/** Before updating one or several. @param go does it, and answers if it worked */
export function UpdateAddons({server, packs, those, busy, go, close}: {server: Server, packs?: boolean, those: Addon[], busy: boolean, go: () => Promise<boolean>, close: () => void}) {
  const one = those.length === 1 ? those[0]! : undefined, on = isRunning(server) ? 'O servidor continua ligado, e a troca vale quando ele reiniciar. ' : ''
  return <Modal size="large" title={one ? `Atualizar ${one.title}` : `Atualizar os ${those.length}`} about={on + (one ? `Da versão ${one.version} para a ${one.update!.version}. O que mudou, nas palavras de quem fez:` : 'Abra cada um para ver o que mudou.')} close={close}
    foot={<><Button disabled={busy} onClick={close}>Cancelar</Button><Button look="main" disabled={busy} onClick={async () => { if (await go()) close() }}>{busy ? 'Atualizando' : one ? `Atualizar para ${one.update!.version}` : 'Atualizar os ' + those.length}</Button></>}>
    {one ? <Changes packs={packs} server={server.id} file={one.file} release={one.update!.id}/> : <ul>{those.map(({file, title, version, update}) => <li key={file} className={DIVIDED + ' py-2.5'}>
      <Unfold name={<span className="wrap-anywhere"><span className="text-ink">{title}</span> <span className="text-md font-normal text-faint">da {version} para a {update!.version}</span></span>}><Changes packs={packs} server={server.id} file={file} release={update!.id}/></Unfold></li>)}</ul>}</Modal>
}
