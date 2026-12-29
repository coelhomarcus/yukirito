import {ChevronDown, CircleAlert, LoaderCircle, Power, RefreshCw, RotateCw, Square, type LucideIcon} from 'lucide-react'
import {useEffect, useState, type ReactNode} from 'react'
import {useNavigate} from 'react-router'
import {FOLLOWED} from '../address'
import {useWatch} from '../api/watch'
import type {Server} from '../api/types'
import {Update} from '../github/Update'
import {Mark} from '../marks/Mark'
import {actAll, useBusy, type Together} from '../servers/actions'
import {Address} from '../servers/Header'
import {askLeave, type Leaving} from '../servers/Leave'
import {playersOf} from '../servers/playing'
import {isReady, isRunning, useServers} from '../state'
import {Button, Choice, More} from '../ui'
import {cx} from '../ui/looks'
import {ABOVE, CARD, COVER, FACTS, Line, Memory, Said} from './Card'
import {memoryOf, told, type Network} from './networks'

/** Where this browser keeps if a network is open. */
const kept = (id: string) => 'network-' + id

/** A network: a single card, by its proxy, which opens to show who is in it. */
export function NetworkCard({network}: {network: Network}) {
  const {id, name, proxy, servers, project} = network, [open, setOpen] = useState(() => localStorage.getItem(kept(id)) === 'open'), [mood, said] = told(servers), {used, limit} = memoryOf(servers), {count} = playersOf(servers)
  function flip() {
    if (open) localStorage.removeItem(kept(id))
    else localStorage.setItem(kept(id), 'open')
    setOpen(!open)
  }
  return <div className="relative rounded-surface bg-card has-[[data-open]]:z-3">
    <div className={cx(CARD, 'min-h-20 rounded-t-surface py-3.5 only:rounded-b-surface')}>
      <Folder servers={servers} dim={mood === 'off'}/>
      <div className="min-w-0 flex-1"><button type="button" className={'flex max-w-full items-center gap-1.5 rounded-[inherit] text-left text-lg leading-tight font-medium tracking-name wrap-anywhere ' + COVER} aria-expanded={open} onClick={flip}>{name}<ChevronDown className={cx('flex-none text-faint transition-[rotate] duration-200 ease-soft group-hover:text-ink', open && 'rotate-180')} size={18} aria-hidden/></button>
        <div className={'mt-1 ' + FACTS}><Said mood={mood}>{said}</Said>{count > 0 && <span className="text-ink">{count} jogando</span>}<Address server={proxy}/></div></div>
      {limit > 0 && <Memory used={used} limit={limit}/>}<Powers network={network}/></div>
    {project && <News project={project} now={new Set(servers.flatMap(({origin}) => origin?.project === project ? origin.version : []))}/>}
    {open && <ul>{servers.map(server => <Line key={server.id} server={server}/>)}</ul>}</div>
}

/** The marks of the first ones, together as in a folder. */
const Folder = ({servers, dim}: {servers: Server[], dim: boolean}) => <span className={cx('grid size-12 flex-none grid-cols-[auto_auto] place-content-center gap-[3px] rounded-[14px] bg-raised transition group-hover:bg-hover', dim && 'opacity-50 group-hover:opacity-100')}>{servers.slice(0, 4).map(({id, software}) => <Mark key={id} software={software} size={18}/>)}</span>

/** What is done with all of them at once, the proxy first. */
function Powers({network: {name, servers}}: {network: Network}) {
  const [busy, work] = useBusy(), off = servers.filter(one => !isRunning(one) && isReady(one)), on = servers.filter(one => one.state === 'ON' && isReady(one)), up = servers.filter(one => isRunning(one) && one.state !== 'STOPPING' && one.state !== 'LOST')
  const all = (action: Together, some: Server[]) => work(() => actAll(some, action))
  async function sure(title: string, action: Leaving, some: Server[]) {
    const after = await askLeave(action, some, [], title)
    if (after !== undefined) await work(() => actAll(some, action, after))
  }
  if (!servers.some(isRunning)) return off.length > 0 && <Button className={ABOVE} look="go" icon={Power} disabled={busy} onClick={() => all('start', off)}>Ligar todos</Button>
  if (!up.length) return //all of them are on their way down
  return <More className={ABOVE} title={'Mais de ' + name}>{off.length > 0 && <Choice icon={Power} disabled={busy} onClick={() => all('start', off)}>Ligar todos</Choice>}{on.length > 0 && <Choice icon={RotateCw} disabled={busy} onClick={() => sure(`Reiniciar ${name}?`, 'restart', on)}>Reiniciar todos</Choice>}
    <Choice icon={Square} bad disabled={busy} onClick={() => sure(`Desligar ${name}?`, 'stop', up)}>Desligar todos</Choice></More>
}

/** What its repository has to say: a newer version, the one that is arriving, or why it stopped. @param now the versions its servers are in, more than one if an update stopped in the middle */
function News({project, now}: {project: string, now: Set<string>}) {
  const {state} = useServers(), navigate = useNavigate(), [open, setOpen] = useState(false), one = state?.projects?.find(({id}) => id === project)
  if (!one) return
  const {next, doing, error} = one
  return <>{doing && !open ? <Notice icon={LoaderCircle} turning>{doing}</Notice>
    : error && !open ? <Notice icon={CircleAlert} act={<Button small onClick={() => navigate(FOLLOWED)}>Ver detalhes</Button>}><span className="text-red">{error}</span></Notice>
    : next && <Notice icon={RefreshCw} act={<Button small onClick={() => setOpen(true)}>Ver e atualizar</Button>}><span className="text-ink">Saiu a versão {next}</span>{now.size === 1 && `, e a rede está na ${[...now][0]}`}</Notice>}
    {open && <Updating project={project} close={() => setOpen(false)}/>}</>
}
const Notice = ({icon: Icon, turning, act, children}: {icon: LucideIcon, turning?: boolean, act?: ReactNode, children: ReactNode}) => <div className="flex min-h-13 items-center gap-3 border-t border-line py-2.5 pr-5 pl-5 text-md text-soft max-md:pr-4" role="status"><Icon className={cx('flex-none', turning && 'animate-spin')} size={18} aria-hidden/><p className="min-w-0 flex-1 wrap-anywhere">{children}</p>{act}</div>

/** The same window of Administração, GitHub. */
function Updating({project, close}: {project: string, close: () => void}) {
  const {data, isFetching} = useWatch('projects', {}, 1500), [next, setNext] = useState<NonNullable<typeof one>['next']>(), one = data?.projects.find(({id}) => id === project)
  useEffect(() => {
    if (next || isFetching) return //what was there may be old
    if (one?.next) setNext(one.next)
    else close() //somebody else has just updated it
  }, [isFetching])
  return one && next && <Update project={one} next={next} close={close}/>
}
