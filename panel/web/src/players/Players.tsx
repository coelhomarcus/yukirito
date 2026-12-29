import {Ban, CircleAlert, DoorOpen, ListChecks, Plus, ShieldCheck, ShieldOff, UserCheck, UserMinus, Users, type LucideIcon} from 'lucide-react'
import {useState, type FormEvent, type ReactNode} from 'react'
import {Link, Navigate, useParams} from 'react-router'
import {serverPath} from '../address'
import {api} from '../api/client'
import type {Ban as BanOf, PlayerAction, Players, Server} from '../api/types'
import {put, useWatch} from '../api/watch'
import {useBusy} from '../servers/actions'
import {plain} from '../shell/found'
import {Face, SkinWindow} from '../skin/Skin'
import {Block, Button, Choice, Empty, Failed, Field, Heading, Input, Loading, Modal, More, Note, SearchBox, Tag} from '../ui'
import {AT_END, buttonLook, LINE, LINK, SURFACE} from '../ui/looks'
import {SideLink} from '../ui/Side'
import {moment, plural} from '../words'
import {everyone, inGroup, type GroupPath, type Person} from './groups'

/** Each thing done to a player: the name of the window, the button, what is said afterwards and what changes for them. */
const DEEDS: Record<PlayerAction, {title: string, verb: string, done: string, about?: string, reason?: boolean, risky?: boolean}> = {
  op: {title: 'Dar OP', verb: 'Dar OP', done: 'virou OP', about: 'Quem é OP usa todos os comandos do jogo, até os de banir e de desligar o servidor.'},
  deop: {title: 'Tirar o OP', verb: 'Tirar o OP', done: 'não é mais OP'},
  allow: {title: 'Pôr na whitelist', verb: 'Pôr na whitelist', done: 'entrou na whitelist'},
  disallow: {title: 'Tirar da whitelist', verb: 'Tirar da whitelist', done: 'saiu da whitelist'},
  kick: {title: 'Expulsar', verb: 'Expulsar', done: 'foi expulso', about: 'Sai agora, mas pode entrar de novo.', reason: true, risky: true},
  ban: {title: 'Banir', verb: 'Banir', done: 'foi banido', about: 'Sai agora e não entra mais, até você desbanir.', reason: true, risky: true},
  pardon: {title: 'Desbanir', verb: 'Desbanir', done: 'pode entrar de novo'}
}
interface Asking { action: PlayerAction, name?: string }

/** For how long the game still says that who has just left is online. */
const LATE = 7000
/** What the game writes when there is no reason, and when it wasn't a player who banned. */
const NO_REASON = 'Banned by an operator.', CONSOLE = ['Server', 'Console', '(Unknown)']

/** The parts of the page, with the button that puts someone in each. */
const GROUPS: {path: GroupPath, name: string, icon: LucideIcon, add?: PlayerAction, verb?: string, empty: string}[] = [
  {path: '', name: 'Todos', icon: Users, empty: 'Ninguém entrou ainda.'},
  {path: 'op', name: 'OP', icon: ShieldCheck, add: 'op', verb: 'Dar OP', empty: 'Ninguém é OP.'},
  {path: 'whitelist', name: 'Whitelist', icon: ListChecks, add: 'allow', verb: 'Pôr na whitelist', empty: 'Ninguém na whitelist.'},
  {path: 'banidos', name: 'Banidos', icon: Ban, add: 'ban', verb: 'Banir alguém', empty: 'Ninguém está banido.'}
]
/** From how many on it is worth searching, and how many are drawn at once. */
const MANY = 8, SHOWN = 60

/** Who is in the server, who has already been, and its lists. */
export function PlayersPage({server}: {server: Server}) {
  const {id} = server, {group: path = ''} = useParams(), {data, error} = useWatch('players', {server: id}, 5000), [asking, setAsking] = useState<Asking>(), [busy, work] = useBusy(), [out, setOut] = useState<Record<string, number>>({}), [text, find] = useState(''), on = server.state === 'ON'
  const group = GROUPS.find(one => one.path === path)
  if (!group) return <Navigate to={serverPath(id, 'jogadores')} replace/>
  const act = (action: PlayerAction, name: string, reason?: string) => work(async () => {
    put(['players', {server: id}], await api('player', {server: id, action, name, ...reason && {reason}}))
    if (action === 'kick' || action === 'ban') setOut({...out, [name.toLowerCase()]: Date.now() + LATE})
  }, `${name} ${DEEDS[action].done}.`)
  if (!data) return <><Heading part title="Jogadores"/>{error ? <Failed>{error.message}</Failed> : <Loading/>}</>
  const people = everyone(data, name => out[name.toLowerCase()]! > Date.now()), still = busy || !on, own = people.all.filter(inGroup[group.path]), looked = (those: Person[]) => those.filter(one => plain(one.name).includes(plain(text)))
  const count = (data.count || 0) - (data.online?.length || 0) + people.online.length, {whitelist} = data
  const lines: Record<GroupPath, string> = {'': on && data.online ? count ? `${count} online agora` : 'Ninguém online agora' : 'Quem já entrou', op: 'Usam todos os comandos', whitelist: whitelist ? 'Ligada: só eles entram' : 'Desligada agora', banidos: 'Não podem entrar'}
  const list = (those: Person[]) => <People people={looked(those)} inside={group.path} still={still} act={act} ask={(action, name) => setAsking({action, name})}/>
  return <div className="grid grid-cols-[250px_minmax(0,1fr)] items-start gap-8 max-lg:grid-cols-1 max-lg:gap-gap">
    <nav className="sticky top-6 grid gap-0.5 max-lg:static max-lg:grid-cols-4 max-lg:rounded-surface max-lg:bg-card max-lg:p-1.5 max-md:grid-cols-2" aria-label="Jogadores">{GROUPS.map(({path, name, icon}) => <SideLink key={path} to={serverPath(id, 'jogadores' + (path && '/' + path))} icon={icon} name={name} line={lines[path]} count={people.all.filter(inGroup[path]).length} current={path === group.path}/>)}</nav>
    <div className="min-w-0"><Heading part title={group.path ? group.name : 'Jogadores'} about={group.path === 'whitelist' ? <>{whitelist ? 'Só entra quem está aqui.' : 'Está desligada: entra qualquer um, na lista ou não.'} <Link className={LINK} to={serverPath(id, 'configuracoes/jogo')}>{whitelist ? 'Desligar' : 'Ligar'} em Configurações</Link></> : group.path === 'op' ? 'Usam todos os comandos do jogo, até os de banir e de desligar o servidor.' : undefined}>
        {own.length >= MANY && <SearchBox key={group.path} className="w-56 max-md:w-full" label="Procurar pelo nome" value="" find={find}/>}{group.add && <Button look="main" icon={Plus} disabled={still} onClick={() => setAsking({action: group.add!})}>{group.verb}</Button>}</Heading>
      {!on && <Note>Com o servidor desligado dá para ver as listas, mas não mudar.</Note>}
      {group.path === 'op' && own.length > 0 && <Unguarded server={server} name={own[0]!.name}/>}
      {group.path ? own.length ? <section className={SURFACE + ' py-2.5!'}>{list(own)}</section> : <Empty icon={group.icon}>{group.empty}</Empty> : <div className="grid grid-cols-1 gap-gap">
        {on && <Block title="Online agora" note={data.online && `${count} de ${data.most || 0}`} flush={people.online.length > 0}>{people.online.length ? list(people.online) : <p className="text-soft">{!data.online ? 'O servidor não respondeu quem está online.' : count ? `${plural(count, 'jogador', 'jogadores')}, mas o servidor não disse os nomes.` : 'Ninguém está jogando.'}</p>}</Block>}
        {people.before.length > 0 && <Block title="Já entraram" note={people.before.length} flush>{list(people.before)}</Block>}
        {people.never.length > 0 && <Block title="Estão numa lista, mas nunca entraram" note={people.never.length} flush>{list(people.never)}</Block>}
        {!on && !people.all.length && <Empty icon={Users}>{group.empty}</Empty>}</div>}</div>
    {asking && <Ask asking={asking} players={data} busy={busy} close={() => setAsking(undefined)} send={async (name, reason) => { if (await act(asking.action, name, reason)) setAsking(undefined) }}/>}</div>
}

/** Without Mojang checking the accounts, a name is all it takes to be an operator. Behind a proxy that is how it has to be, and the proxy is who checks. */
function Unguarded({server: {id, internal}, name}: {server: Server, name: string}) {
  const {data} = useWatch('options', {server: id}, 30_000)
  if (data?.values['online-mode'] !== 'false') return
  return internal ? <Note icon={ShieldCheck}>Quem confere as contas é o proxy, e só ele chega neste servidor. Deixe as contas originais ligadas lá, ou qualquer um entra com o nome de um OP.</Note>
    : <Note tone="warn" icon={CircleAlert} act={<Link className={buttonLook({small: true})} to={serverPath(id, 'configuracoes/jogo')}>Abrir em Configurações</Link>}>Entra qualquer conta: quem usar o nome de {name} entra como OP e manda no servidor. Ligue <b className="font-medium">Só contas originais</b> ou use um plugin de login.</Note>
}

/** Why somebody is banned, by whom and since when, when the game knows it. */
const sentence = ({reason, by, at}: BanOf) => [reason === NO_REASON ? '' : reason, by && (CONSOLE.includes(by) ? 'pelo painel ou pelo console' : 'por ' + by), at > 0 && moment(at)].filter(Boolean).join(', ')

/** A list of them. Each one has the same menu wherever it shows, and in a list also the button that takes it out of there. */
function People({people, inside, still, act, ask}: {people: Person[], inside: GroupPath, still: boolean, act: (action: PlayerAction, name: string) => void, ask: (action: PlayerAction, name: string) => void}) {
  const [shown, show] = useState(SHOWN)
  if (!people.length) return <p className="py-3.5 text-faint">Ninguém com esse nome.</p>
  return <><ul>{people.slice(0, shown).map(({name, online, op, listed, ban}) => <Player key={name} name={name} about={ban && (sentence(ban) || 'Banido')} tags={<>{online && inside && <Tag tone="on">Online</Tag>}{op && inside !== 'op' && <Tag>OP</Tag>}{listed && inside !== 'whitelist' && <Tag>Whitelist</Tag>}{ban && inside !== 'banidos' && <Tag tone="bad">Banido</Tag>}</>}>
    {inside && <Button small disabled={still} onClick={() => act(inside === 'op' ? 'deop' : inside === 'whitelist' ? 'disallow' : 'pardon', name)}>{inside === 'op' ? 'Tirar o OP' : inside === 'whitelist' ? 'Tirar' : 'Desbanir'}</Button>}
    <More className={'relative ' + AT_END} title={'Mais de ' + name}>
      <Choice icon={op ? ShieldOff : ShieldCheck} disabled={still} onClick={() => op ? act('deop', name) : ask('op', name)}>{op ? 'Tirar o OP' : 'Dar OP'}</Choice>
      <Choice icon={listed ? UserMinus : UserCheck} disabled={still} onClick={() => act(listed ? 'disallow' : 'allow', name)}>{listed ? 'Tirar da whitelist' : 'Pôr na whitelist'}</Choice>
      {online && <Choice icon={DoorOpen} disabled={still} onClick={() => ask('kick', name)}>Expulsar</Choice>}
      {ban ? <Choice icon={UserCheck} disabled={still} onClick={() => act('pardon', name)}>Desbanir</Choice> : <Choice icon={Ban} bad disabled={still} onClick={() => ask('ban', name)}>Banir</Choice>}</More></Player>)}</ul>
    {people.length > shown && <p className="pt-3.5 text-center"><Button small onClick={() => show(shown + SHOWN)}>Mostrar mais {Math.min(SHOWN, people.length - shown)}</Button></p>}</>
}

function Player({name, about, tags, children}: {name: string, about?: string, tags?: ReactNode, children: ReactNode}) {
  const [open, setOpen] = useState(false)
  return <li className={LINE + ' min-h-14! has-[[data-open]]:relative has-[[data-open]]:z-3 max-md:flex-wrap max-md:gap-y-1'}><div className="min-w-0 flex-1 wrap-anywhere"><button type="button" className="group inline-flex max-w-full items-center gap-3.5 py-1 text-left" aria-haspopup="dialog" onClick={() => setOpen(true)}><Face name={name}/><span className="min-w-0"><b className="underline-offset-3 group-hover:underline">{name}</b>{about && <small className="mt-px block text-md text-faint">{about}</small>}</span></button></div>{tags}{children}{open && <SkinWindow name={name} close={() => setOpen(false)}/>}</li>
}

/** The window for when the name, or the reason, is missing. */
function Ask({asking: {action, name: given}, players: {seen}, busy, send, close}: {asking: Asking, players: Players, busy: boolean, send: (name: string, reason: string) => void, close: () => void}) {
  const {title, verb, about, reason, risky} = DEEDS[action], [name, setName] = useState(given || ''), [why, setWhy] = useState('')
  function submit(event: FormEvent) {
    event.preventDefault()
    send(name.trim(), why.trim())
  }
  return <Modal size="slim" title={given ? `${title.replace(/ OP$/, '')} ${action === 'op' ? 'OP a ' : ''}${given}` : title} about={about} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button type="submit" form="player" look={risky ? 'danger' : 'main'} disabled={busy || !name.trim()}>{verb}</Button></>}>
    <form id="player" className="grid grid-cols-1 gap-5" onSubmit={submit}>
      {!given && <Field label="Nome no Minecraft"><Input autoFocus required list="seen" maxLength={17} pattern="\s*[.*]?[A-Za-z0-9_]{1,16}\s*" title="Até 16 letras, números ou _" autoComplete="off" autoCapitalize="none" spellCheck={false} value={name} onChange={event => setName(event.target.value)}/><datalist id="seen">{seen.map(one => <option key={one} value={one}/>)}</datalist></Field>}
      {reason && <Field label="Motivo" hint="O jogador lê. Pode ficar vazio."><Input autoFocus={!!given} maxLength={200} autoComplete="off" value={why} onChange={event => setWhy(event.target.value)}/></Field>}</form></Modal>
}
