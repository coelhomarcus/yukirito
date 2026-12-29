import {Check, Download} from 'lucide-react'
import {useState} from 'react'
import {Link, useLocation, useParams} from 'react-router'
import {fileAt} from '../address'
import type {Addon, Release, Server, Sheet} from '../api/types'
import {useWatch} from '../api/watch'
import {kindOf} from '../state'
import {Back, Block, Button, Loading, Note, Tag} from '../ui'
import {buttonLook, DIVIDED} from '../ui/looks'
import {bytes, moment} from '../words'
import {CATEGORIES} from './filters'
import {about, called, Install, RELEASES, searchPath, useInstall, useInstalled} from './parts'
import {Fact, News, SheetPage, useSheet} from './Sheet'

/** All about a plugin, mod or datapack, before installing it. */
export function ProjectPage({server, packs}: {server: Server, packs?: boolean}) {
  const {project = ''} = useParams(), {state} = useLocation(), {sheet, waiting} = useSheet(project, ['plugin', 'mod', 'datapack']), {data: mine} = useInstalled(server.id, packs), back = (state as {back?: string} | null)?.back
  return <><Back to={searchPath(server.id, packs) + (back ? '?' + back : '')}>Voltar para a busca</Back>{sheet ? <Opened server={server} packs={packs} sheet={sheet} own={mine?.installed.find(one => one.project === sheet.project)}/> : waiting}</>
}

function Opened({server, packs, sheet, own}: {server: Server, packs?: boolean, sheet: Sheet, own?: Addon}) {
  const {client, project} = sheet, {one} = called(server, packs), [installing, install] = useState(false), {data} = useWatch('releases', {server: server.id, project, ...about(packs)}, 600_000), serves = !data || data.releases.length > 0
  return <><SheetPage sheet={sheet} categories={CATEGORIES} versions={<Versions packs={packs} server={server} sheet={sheet} own={own} releases={data?.releases}/>}
      acts={own ? <>{own.off ? <Tag>Desligado, versão {own.version}</Tag> : <Tag tone="on"><Check size={14} aria-hidden/>Instalado, versão {own.version}</Tag>}{own.settings && <Link className={buttonLook()} to={fileAt(server.id, own.settings)}>Configurar</Link>}</> : <Button look="main" icon={Download} disabled={!data || !serves} onClick={() => install(true)}>Instalar</Button>}
      notes={<>{!serves && <Note tone="warn">Nenhuma versão deste {one} serve no {kindOf(server)}.</Note>}{one === 'mod' && client === 'required' && <Note tone="warn">Quem joga também precisa instalar este mod no próprio Minecraft.</Note>}</>}
      facts={one === 'mod' && <Fact name="Quem joga precisa instalar">{client === 'required' ? 'Sim' : client === 'optional' ? 'Não, mas pode' : client === 'unsupported' ? 'Não' : 'O autor não disse'}</Fact>}/>
    {installing && <Install packs={packs} server={server} project={sheet} close={() => install(false)}/>}</>
}

/** Those that serve in this server. Any of them can take the place of the installed one. */
function Versions({server, packs, sheet, own, releases}: {server: Server, packs?: boolean, sheet: Sheet, own?: Addon, releases?: Release[]}) {
  const [busy, install] = useInstall(server, packs)
  if (!releases) return <Loading/>
  return <Block title="Versões que servem aqui" note={releases.length} flush={releases.length > 0}>{!releases.length ? <p className="text-soft">Nenhuma serve no {kindOf(server)}.</p> : <ul>{releases.map(one => <li key={one.id} className={DIVIDED + ' py-3.5'}>
    <div className="flex items-center gap-3.5 max-md:flex-wrap"><div className="min-w-0 flex-1 wrap-anywhere"><b className="inline-flex flex-wrap items-center gap-2">{one.version}{one.type !== 'release' && <Tag tone="busy">{RELEASES[one.type]}, em teste</Tag>}</b><small className="block text-md text-faint">{moment(one.at)}, {bytes(one.size)}{one.needs.length > 0 && `, vem com ${one.needs.join(', ')}`}</small></div>
      {own?.version === one.version ? <Tag tone="on"><Check size={14} aria-hidden/>Instalada</Tag> : <Button small icon={Download} disabled={busy} onClick={() => install(sheet, one)}>{own ? 'Trocar por esta' : 'Instalar'}</Button>}</div>
    <News release={one.id}/></li>)}</ul>}</Block>
}
