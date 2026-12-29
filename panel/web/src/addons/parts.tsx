// What the list, the search and the page of a plugin or mod have in common.
import {Blocks, ExternalLink} from 'lucide-react'
import {useState} from 'react'
import {serverPath} from '../address'
import {api} from '../api/client'
import type {Addon, Project, Server} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {useBusy} from '../servers/actions'
import {addonsOf} from '../servers/tabs'
import {isRunning, kindOf} from '../state'
import {Button, Field, Loading, Modal, Select, tell} from '../ui'
import {cx, LINK} from '../ui/looks'
import {bytes, moment} from '../words'

/** What they are called in this server, and one of them. @param packs the datapacks, and not its plugins or mods */
export function called(server: Server, packs?: boolean) {
  const many = packs ? 'Datapacks' : addonsOf(server)!
  return {many, few: many.toLowerCase(), one: many.slice(0, -1).toLowerCase()}
}
const place = (packs?: boolean) => packs ? 'datapacks' : 'plugins'
export const listPath = (server: string, packs?: boolean) => serverPath(server, place(packs))
export const searchPath = (server: string, packs?: boolean) => serverPath(server, place(packs) + '/buscar')
export const projectPath = (server: string, slug: string, packs?: boolean) => serverPath(server, place(packs) + '/buscar/' + slug)
/** What says to the daemon that it is about the datapacks. */
export const about = (packs?: boolean) => packs ? {data: true as const} : {}
export const later = (server: Server) => isRunning(server) ? ' Vale quando o servidor reiniciar.' : ''

export const useInstalled = (server: string, packs?: boolean) => useWatch('addons', {server, ...about(packs)}, 60_000)

/** Its picture in the catalogue, or the same one for all. */
export function Picture({icon, className = 'size-11 rounded-[13px]', size = 22}: Partial<Pick<Project, 'icon'>> & {className?: string, size?: number}) {
  const [broken, setBroken] = useState(''), look = cx('flex-none bg-raised', className)
  return icon && broken !== icon ? <img className={cx(look, 'object-cover')} src={icon} alt="" loading="lazy" onError={() => setBroken(icon)}/> : <span className={cx(look, 'grid place-items-center text-faint')}><Blocks size={size} strokeWidth={1.5} aria-hidden/></span>
}

/** Installs a release and says what happened. */
export function useInstall(server: Server, packs?: boolean) {
  const [busy, work] = useBusy()
  return [busy, async (project: Project, release: {id: string, version: string}) => {
    let off = false, left = ''
    const good = await work(async () => { ({off = false, left = ''} = await api('install', {server: server.id, release: release.id, name: `${project.title} ${release.version}`, ...about(packs)})) })
    if (good) tell(`${project.title} ${release.version} instalado.` + (off ? ' Continua desligado.' : later(server)) + (left && ` O autor pede também ${left}, que não é um datapack.`), true)
    await refresh('addons')
    return good
  }] as const
}

/** Turns one on or off, without taking it from the folder. */
export function useTurn(server: Server, packs?: boolean) {
  const [busy, work] = useBusy()
  return [busy, async ({file, title}: Pick<Addon, 'file' | 'title'>, on: boolean) => {
    await work(() => api('turnaddon', {server: server.id, file, on, ...about(packs)}), `${title || file.replace(/\.disabled$/, '')} ${on ? 'ligado' : 'desligado'}.${later(server)}`)
    await refresh('addons')
  }] as const
}

export const RELEASES = {release: '', beta: 'Beta', alpha: 'Alfa'}

/** Chooses the version and installs it. */
export function Install({server, packs, project, close}: {server: Server, packs?: boolean, project: Project & {about?: string}, close: () => void}) {
  const {title, about: said, slug} = project, {data, error} = useWatch('releases', {server: server.id, project: project.project, ...about(packs)}, 600_000), [picked, pick] = useState(''), [busy, install] = useInstall(server, packs), release = data?.releases.find(one => one.id === (picked || data.choice))
  return <Modal size="slim" title={'Instalar ' + title} about={said} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button look="main" disabled={busy || !release} onClick={async () => { if (await install(project, release!)) close() }}>{busy ? 'Instalando' : 'Instalar'}</Button></>}>
    <div className="grid grid-cols-1 gap-5">{!data ? error ? <p className="text-red">{error.message}</p> : <Loading/> : !release ? <p>Nenhuma versão dele serve no {kindOf(server)}.</p> : <>
      <Field label="Versão" hint={`De ${moment(release.at)}, com ${bytes(release.size)}.${release.type === 'release' ? '' : ' Ainda está em teste e pode ter erros.'}`}><Select options={data.releases.map(one => [one.id, one.version + (RELEASES[one.type] && `, ${RELEASES[one.type].toLowerCase()}`)] as const)} value={release.id} change={pick}/></Field>
      {release.needs.length > 0 && <p className="text-soft">Ele não funciona sozinho. Vem junto: <span className="text-ink">{release.needs.join(', ')}</span>.</p>}</>}
      <p><a className={LINK} href={'https://modrinth.com/project/' + slug} target="_blank" rel="noreferrer">Ver no Modrinth <ExternalLink className="inline align-[-2px]" size={14} aria-hidden/></a></p></div></Modal>
}
