// Taking a server to another version of its program, with what becomes of each plugin or mod said before.
import {CircleAlert, RefreshCw} from 'lucide-react'
import {useEffect, useState, type ReactNode} from 'react'
import {Link} from 'react-router'
import {FOLLOWED} from '../address'
import {called, listPath, Picture, RELEASES} from '../addons/parts'
import {api} from '../api/client'
import type {Calls, Fated, Server} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {Mark} from '../marks/Mark'
import {packPath} from '../modpacks/Packs'
import {useBusy} from '../servers/actions'
import {addonsOf} from '../servers/tabs'
import {installing, isRunning, kindOf} from '../state'
import {Button, Field, Loading, Modal, Note, Select, Switch, Tag} from '../ui'
import {ADVANCED, Opens} from '../ui/Advanced'
import {Meter} from '../ui/Gauge'
import {DIVIDED, LINK} from '../ui/looks'
import {plural} from '../words'

type Targets = Calls['targets'][1]

/** What the server runs, and the way to another version of it. @param children what else is known of the program */
export function Version({server, children}: {server: Server, children: ReactNode}) {
  const {id, software, busy, version, pack, install} = server, movable = software !== 'custom' && !pack && !server.origin && install === 'READY', {data} = useWatch('targets', {server: id}, 600_000, movable), [open, setOpen] = useState(false), step = installing(server), held = !!busy, some = movable && !!data?.versions.length
  useEffect(() => { if (!held) void Promise.all([refresh('details'), refresh('targets'), refresh('addons')]) }, [held, version])
  return <div><div className="flex items-center gap-3.5 max-md:flex-wrap"><Mark software={software} size={44}/><div className="min-w-0 flex-1 wrap-anywhere"><p>{kindOf(server)}</p><div className="text-faint" role="status">{children}
          {pack && <p>Do modpack <Link className={LINK} to={packPath(pack.slug)}>{pack.title}</Link> {pack.version}, que escolhe a versão. <Link className={LINK} to={listPath(id)}>Atualizar em Mods</Link></p>}
          {server.origin && <p>Do repositório {server.origin.name}, na versão {server.origin.version}. Ele escolhe o programa e os arquivos. <Link className={LINK} to={FOLLOWED}>Ver em Administração</Link></p>}
          {held ? <p>{busy}{step && `, ${step.value} ${step.of || ''}`}</p> : movable && data && !some && <p>É a versão mais nova.</p>}</div></div>
      {some && !held && <Button icon={RefreshCw} className="max-md:w-full" onClick={() => setOpen(true)}>Trocar a versão</Button>}</div>
    {held && step && <Meter className="mt-4 h-1.5" part={step.part} whole={step.whole} label="Quanto já baixou"/>}
    {movable && data?.error && !held && <Note className="mt-4" tone="bad" icon={CircleAlert} role="status">{data.error}</Note>}
    {open && some && <Move server={server} targets={data} close={() => setOpen(false)}/>}</div>
}

function Move({server, targets: {versions, recommended, early = 0, world}, close}: {server: Server, targets: Targets, close: () => void}) {
  const {id, name, version: now, proxy} = server, [picked, pick] = useState(''), [flipped, flip] = useState<string[]>([]), [busy, work] = useBusy(), on = isRunning(server), asks = !!addonsOf(server) && !proxy
  const version = versions.includes(picked) ? picked : recommended && versions.includes(recommended) ? recommended : versions[0]!, {data, error, isPlaceholderData} = useWatch('fates', {server: id, version}, 600_000, asks), all = isPlaceholderData ? undefined : data?.addons
  //one that nobody says it works starts off, and one that nobody knows starts on
  const key = (one: Fated) => version + '/' + one.file, stays = (one: Fated) => (one.fate === 'unknown') !== flipped.includes(key(one)), of = (...fates: Fated['fate'][]) => all?.filter(one => fates.includes(one.fate)) || [], doubtful = of('none', 'unknown')
  async function send() {
    if (!await work(() => api('switch', {server: id, version, off: doubtful.filter(one => !stays(one)).map(one => one.file)}))) return
    await refresh('state')
    close()
  }
  return <Modal title="Trocar a versão" about={`${name}, que está na ${now}`} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button look="main" disabled={busy || on || asks && !all} onClick={send}>Trocar para a {version}</Button></>}>
    <div className="grid grid-cols-1 gap-5">
      {on && <Note className="" tone="warn">Desligue o servidor primeiro.</Note>}
      <Field label={proxy ? 'Versão do Velocity' : 'Versão do Minecraft'} hint={versions.indexOf(version) < early ? `Mais nova que a recomendada, a ${recommended}: pode ter erros.` : !proxy && 'Os jogadores entram com esta mesma versão.'}><Select options={versions.map(one => [one, one === recommended ? one + ', recomendada' : one] as const)} value={version} change={pick}/></Field>
      {world && <Note className="" tone="warn" icon={CircleAlert}>O mundo é convertido ao ligar na versão nova, e só volta para a {now} pelo backup.</Note>}
      {asks && (all ? all.length > 0 && <Addons server={server} version={version} doubtful={doubtful} update={of('update')} fits={of('fits')} stays={stays} flip={one => flip(flipped.includes(key(one)) ? flipped.filter(each => each !== key(one)) : [...flipped, key(one)])}/> : error ? <p className="text-red" role="alert">{error.message}</p> : <Loading/>)}
      <ul className="grid gap-2"><li>Antes de tudo, é feito um backup. Se algo falhar, o servidor volta sozinho a ele.</li><li>{proxy ? 'Os plugins e as configurações ficam.' : 'O mundo e as configurações ficam.'}</li>{world && <li>Só dá para ir para uma versão mais nova: o Minecraft não abre um mundo numa mais velha.</li>}{proxy && <li>O Modrinth não diz em qual versão do Velocity cada plugin funciona. Se um parar, procure outra versão dele em Plugins.</li>}</ul></div></Modal>
}

/** What happens to each one, the ones to decide first. */
function Addons({server, version, doubtful, update, fits, stays, flip}: {server: Server, version: string, doubtful: Fated[], update: Fated[], fits: Fated[], stays: (one: Fated) => boolean, flip: (one: Fated) => void}) {
  const {one, few} = called(server), many = (count: number) => plural(count, one, few)
  return <section><h3 className="text-ink">{called(server).many} na {version}</h3>
    {doubtful.length > 0 ? <><p className="mt-1">{doubtful.length === 1 ? `Escolha o que fazer com 1 ${one}` : `Escolha o que fazer com ${doubtful.length} ${few}`}. O que ficar desligado continua na pasta, com .disabled no fim do nome.</p>
      <ul className="mt-2">{doubtful.map(each => <Line key={each.file} addon={each} about={`${each.fate === 'none' ? `Não tem versão para a ${version}` : 'Não é do Modrinth, então não dá para saber se serve'}. Vai ficar ${!stays(each) ? 'desligado' : each.fate === 'unknown' ? 'ligado' : one === 'mod' ? 'ligado, e o servidor pode não ligar com ele' : 'ligado, e pode não funcionar'}.`}><Switch label={`Deixar ${each.title || each.file} ligado`} on={stays(each)} change={() => flip(each)}/></Line>)}</ul></>
      : <p className="mt-1">Todos servem.</p>}
    {update.length > 0 && <Group title={`${many(update.length)} ${update.length === 1 ? 'será atualizado' : 'serão atualizados'}`}>{update.map(each => <Line key={each.file} addon={each} about={`Da ${each.version} para a ${each.next!.version}`}>{each.next!.type !== 'release' && <Tag tone="busy">{RELEASES[each.next!.type]}, em teste</Tag>}</Line>)}</Group>}
    {fits.length > 0 && <Group title={`${many(fits.length)} já ${fits.length === 1 ? 'serve' : 'servem'}`}>{fits.map(each => <Line key={each.file} addon={each} about={`Continua na ${each.version}`}/>)}</Group>}</section>
}

const Group = ({title, children}: {title: string, children: ReactNode}) => <details className={ADVANCED + ' mt-2.5'}><summary><Opens/>{title}</summary><ul>{children}</ul></details>
const Line = ({addon: {file, title, icon}, about, children}: {addon: Fated, about: string, children?: ReactNode}) => <li className={DIVIDED + ' flex min-h-14 items-center gap-3 py-2'}><Picture className="size-9 rounded-[11px]" size={18} icon={icon}/><div className="min-w-0 flex-1 wrap-anywhere"><b className="block text-ink">{title || file}</b><small className="block text-md text-faint">{about}</small></div>{children}</li>
