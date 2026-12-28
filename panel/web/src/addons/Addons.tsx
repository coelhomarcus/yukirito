import {ArrowLeft, Blocks, ExternalLink, FileBox, Plus, RefreshCw, Trash2} from 'lucide-react'
import {useState} from 'react'
import {Link, useNavigate} from 'react-router'
import {serverPath} from '../address'
import {api} from '../api/client'
import type {Addon, Found, Project, Server} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {useBusy} from '../servers/actions'
import {addonsOf} from '../servers/tabs'
import {isRunning, kindOf} from '../state'
import {ask, Block, Button, Empty, Failed, Field, Heading, Loading, Modal, Note, SearchBox, Select, Tag, tell} from '../ui'
import {AT_END, buttonLook, cx, LINE, LINK} from '../ui/looks'
import {bytes, compact, moment, plural} from '../words'

const ROW = LINE + ' min-h-17! py-3! max-md:has-[>[data-wide]]:flex-wrap', TEXTS = 'min-w-0 flex-1 wrap-anywhere max-md:in-[li:has(>[data-wide])]:basis-[calc(100%-80px)]', DETAIL = 'block text-md text-faint'
const PICTURE = 'grid size-10 flex-none place-items-center rounded-[12px] bg-raised object-cover text-faint'

const later = (server: Server) => isRunning(server) ? ' Vale quando o servidor reiniciar.' : ''
/** Its picture on Modrinth, or the same one for all. */
function Picture({icon}: Partial<Pick<Project, 'icon'>>) {
  const [broken, setBroken] = useState('')
  return icon && broken !== icon ? <img className={PICTURE} src={icon} width={40} height={40} alt="" loading="lazy" onError={() => setBroken(icon)}/> : <span className={PICTURE}><Blocks size={20} strokeWidth={1.5} aria-hidden/></span>
}

/** The plugins or mods of a server. */
export function Installed({server}: {server: Server}) {
  const {id} = server, kind = addonsOf(server)!, one = kind.slice(0, -1).toLowerCase(), {data, error} = useWatch('addons', {server: id}, 60_000), [busy, work] = useBusy()
  const navigate = useNavigate(), old = data?.installed.filter(one => one.update) || []
  const update = ({title, update}: Addon) => api('install', {server: id, release: update!.id, name: `${title} ${update!.version}`})
  async function updateThem(those: Addon[]) {
    await work(async () => { for (const each of those) await update(each) }, (those.length === 1 ? `${those[0]!.title} atualizado.` : 'Tudo atualizado.') + later(server))
    await refresh('addons')
  }
  async function remove({file, title}: Addon) {
    if (!await ask(`Remover ${title || file}?`, 'O arquivo some da pasta. As configurações dele ficam, para o caso de você instalar de novo.', 'Remover')) return
    await work(() => api('uninstall', {server: id, file}), 'Removido.' + later(server))
    await refresh('addons')
  }
  return <><Heading part title={kind}><Button look="main" icon={Plus} onClick={() => navigate(serverPath(id, 'plugins/buscar'))}>Adicionar {one}</Button></Heading>
    {server.outdated && <Note tone="warn">Algo mudou e só vale depois de reiniciar.</Note>}
    {data?.silent && <Note tone="warn">O Modrinth não respondeu: por enquanto aparecem só os nomes dos arquivos.</Note>}
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : <Block title="Instalados" note={data.installed.length > 0 && data.installed.length} flush={data.installed.length > 0} aside={old.length > 1 && <Button small icon={RefreshCw} disabled={busy} onClick={() => updateThem(old)}>Atualizar os {old.length}</Button>}>
      {!data.installed.length ? <Empty icon={Blocks}>Nenhum {one} ainda. Busque um para adicionar, ou envie o .jar em Arquivos, na pasta {kind.toLowerCase()}.</Empty>
        : <ul>{data.installed.map(each => <li key={each.file} className={ROW}>{each.title ? <Picture icon={each.icon}/> : <span className={PICTURE}><FileBox size={20} strokeWidth={1.5} aria-hidden/></span>}
          <div className={TEXTS}><b>{each.title || each.file}</b><small className={DETAIL}>{each.title ? 'Versão ' + each.version : data.silent ? bytes(each.size) : bytes(each.size) + ', não é do Modrinth'}</small></div>
          {each.update && <Button small className="max-md:flex-1" data-wide icon={RefreshCw} disabled={busy} onClick={() => updateThem([each])}>Atualizar para {each.update.version}</Button>}
          <Button className={AT_END} look="quiet" icon={Trash2} title={'Remover ' + (each.title || each.file)} disabled={busy} onClick={() => remove(each)}/></li>)}</ul>}</Block>}</>
}

/** Where to look for more of them. */
export function Search({server}: {server: Server}) {
  const {id} = server, kind = addonsOf(server)!.toLowerCase(), [text, setText] = useState(''), [more, setMore] = useState<{text: string, found: Found[]}>({text: '', found: []}), [busy, setBusy] = useState(false), [chosen, choose] = useState<Found>()
  const {data, error, isPlaceholderData} = useWatch('search', {server: id, text, from: 0}, 600_000), {data: mine} = useWatch('addons', {server: id}, 60_000)
  const found = data && [...data.found, ...more.text === text ? more.found : []].filter((one, i, all) => all.findIndex(other => other.project === one.project) === i)
  async function next() {
    setBusy(true)
    try {
      const page = await api('search', {server: id, text, from: data!.found.length + (more.text === text ? more.found.length : 0)})
      setMore({text, found: [...more.text === text ? more.found : [], ...page.found]})
    } catch (e) {
      tell((e as Error).message)
    }
    setBusy(false)
  }
  return <><p><Link className={cx(buttonLook({look: 'quiet'}), '-mt-2 mb-2.5 -ml-4.5')} to={serverPath(id, 'plugins')}><ArrowLeft size={18} aria-hidden/>{addonsOf(server)}</Link></p>
    <Heading part title={'Adicionar ' + kind} about={`Do catálogo do Modrinth, só os que servem no ${kindOf(server)}.`}/>
    <div className="mb-3.5"><SearchBox className="w-[300px] max-md:w-full" label={'Buscar ' + kind} value="" find={setText} autoFocus/></div>
    {!found ? error ? <Failed>{error.message}</Failed> : <Loading/> : <Block title={text && !isPlaceholderData ? 'Encontrados' : 'Mais baixados'} note={plural(data.total, 'resultado', 'resultados')} flush>
      {!found.length ? <Empty icon={Blocks}>Nada com esse nome para este servidor.</Empty> : <ul className={isPlaceholderData ? 'opacity-50' : undefined}>{found.map(one => <li key={one.project} className={ROW}><Picture icon={one.icon}/>
        <div className={TEXTS}><b>{one.title}</b><small className="line-clamp-2 text-md text-soft">{one.about}</small><small className="mt-0.5 block text-md text-faint">De {one.author}, {compact(one.downloads)} de downloads</small></div>
        {mine?.installed.some(each => each.project === one.project) ? <Tag>Instalado</Tag> : <Button small className="max-md:flex-1" data-wide onClick={() => choose(one)}>Instalar</Button>}</li>)}</ul>}
      {found.length > 0 && data.total > found.length && <p className="pt-4.5 text-center"><Button disabled={busy || isPlaceholderData} onClick={next}>Mostrar mais</Button></p>}</Block>}
    {chosen && <Install server={server} project={chosen} close={() => choose(undefined)}/>}</>
}

/** Chooses the version and installs it. */
function Install({server, project: {project, title, about, slug}, close}: {server: Server, project: Found, close: () => void}) {
  const {data, error} = useWatch('releases', {server: server.id, project}, 600_000), [picked, pick] = useState(''), [busy, work] = useBusy(), release = data?.releases.find(one => one.id === (picked || data.choice))
  async function install() {
    const good = await work(() => api('install', {server: server.id, release: release!.id, name: `${title} ${release!.version}`}), `${title} instalado.${later(server)}`)
    await refresh('addons')
    if (good) close()
  }
  return <Modal size="slim" title={title} about={about} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button look="main" disabled={busy || !release} onClick={install}>{busy ? 'Instalando' : 'Instalar'}</Button></>}>
    <div className="grid grid-cols-1 gap-5">{!data ? error ? <p className="text-red">{error.message}</p> : <Loading/> : !release ? <p>Nenhuma versão dele serve no {kindOf(server)}.</p> : <>
      <Field label="Versão" hint={`De ${moment(release.at)}, com ${bytes(release.size)}.${release.type === 'release' ? '' : ' Ainda está em teste e pode ter erros.'}`}><Select options={data.releases.map(one => [one.id, one.version + (one.type === 'release' ? '' : ', em teste')] as const)} value={release.id} change={pick}/></Field>
      {release.needs.length > 0 && <p className="text-soft">Ele não funciona sozinho. Vem junto: <span className="text-ink">{release.needs.join(', ')}</span>.</p>}</>}
      <p><a className={LINK} href={'https://modrinth.com/project/' + slug} target="_blank" rel="noreferrer">Ver no Modrinth <ExternalLink className="inline align-[-2px]" size={14} aria-hidden/></a></p></div></Modal>
}
