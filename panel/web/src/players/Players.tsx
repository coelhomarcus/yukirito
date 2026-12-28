import {Ban, DoorOpen, Plus, ShieldCheck, ShieldOff, UserCheck, UserMinus, Users} from 'lucide-react'
import {useState, type FormEvent, type ReactNode} from 'react'
import {Link} from 'react-router'
import {serverPath} from '../address'
import {api} from '../api/client'
import type {PlayerAction, Players, Server} from '../api/types'
import {put, useWatch} from '../api/watch'
import {useBusy} from '../servers/actions'
import {Face, SkinWindow} from '../skin/Skin'
import {Block, Button, Choice, Empty, Failed, Field, Halves, Heading, Input, Loading, Modal, More, Note, Tag} from '../ui'
import {LINE, LINK} from '../ui/looks'
import {moment, plural} from '../words'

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

/** Who is in the server, and its lists. */
export function PlayersPage({server}: {server: Server}) {
  const {id} = server, {data, error} = useWatch('players', {server: id}, 5000), [asking, setAsking] = useState<Asking>(), [busy, work] = useBusy(), [out, setOut] = useState<Record<string, number>>({}), on = server.state === 'ON'
  const act = (action: PlayerAction, name: string, reason?: string) => work(async () => {
    put(['players', {server: id}], await api('player', {server: id, action, name, ...reason && {reason}}))
    if (action === 'kick' || action === 'ban') setOut({...out, [name.toLowerCase()]: Date.now() + LATE})
  }, `${name} ${DEEDS[action].done}.`)
  if (!data) return <><Heading part title="Jogadores"/>{error ? <Failed>{error.message}</Failed> : <Loading/>}</>
  const online = data.online?.filter(name => !(out[name.toLowerCase()]! > Date.now())), count = (data.count || 0) - (data.online?.length || 0) + (online?.length || 0)
  const {most = 0, operators, allowed, banned, whitelist} = data, still = busy || !on, same = (list: string[], name: string) => list.some(one => one.toLowerCase() === name.toLowerCase())
  const add = (action: PlayerAction, text: string) => <Button small icon={Plus} disabled={still} onClick={() => setAsking({action})}>{text}</Button>
  return <><Heading part title="Jogadores"/>
    {!on && <Note>Com o servidor desligado dá para ver as listas, mas não mudar.</Note>}
    {on && <Block title="Online agora" note={online && `${count} de ${most}`} flush={!!online?.length}>
      {!online ? <Empty icon={Users}>O servidor não respondeu quem está online.</Empty> : !online.length ? <Empty icon={Users}>{count ? `${plural(count, 'jogador', 'jogadores')}, mas o servidor não disse os nomes.` : 'Ninguém está jogando.'}</Empty>
        : <ul>{online.map(name => {
          const op = same(operators, name), listed = same(allowed, name)
          return <Player key={name} name={name} tags={<>{op && <Tag>OP</Tag>}{listed && <Tag>Whitelist</Tag>}</>}>
            <More title={'Mais de ' + name}>
              <Choice icon={op ? ShieldOff : ShieldCheck} disabled={still} onClick={() => op ? act('deop', name) : setAsking({action: 'op', name})}>{op ? 'Tirar o OP' : 'Dar OP'}</Choice>
              <Choice icon={listed ? UserMinus : UserCheck} disabled={still} onClick={() => act(listed ? 'disallow' : 'allow', name)}>{listed ? 'Tirar da whitelist' : 'Pôr na whitelist'}</Choice>
              <Choice icon={DoorOpen} disabled={still} onClick={() => setAsking({action: 'kick', name})}>Expulsar</Choice>
              <Choice icon={Ban} bad disabled={still} onClick={() => setAsking({action: 'ban', name})}>Banir</Choice></More></Player>
        })}</ul>}</Block>}
    <Halves className="my-gap">
      <List title="Whitelist" note={whitelist ? 'ligada' : 'desligada'} aside={add('allow', 'Pôr alguém')} names={allowed} empty="Ninguém na lista." about={<>{whitelist ? 'Só entra quem está aqui.' : 'Está desligada: entra qualquer um, na lista ou não.'} <Link className={LINK} to={serverPath(id, 'configuracoes/jogo')}>{whitelist ? 'Desligar' : 'Ligar'} em Configurações</Link></>}>{name => <Button small disabled={still} onClick={() => act('disallow', name)}>Tirar</Button>}</List>
      <List title="OP" aside={add('op', 'Dar OP')} names={operators} empty="Ninguém é OP." about="Usam todos os comandos do jogo.">{name => <Button small disabled={still} onClick={() => act('deop', name)}>Tirar</Button>}</List></Halves>
    <Block title="Banidos" note={banned.length > 0 && banned.length} aside={add('ban', 'Banir alguém')} flush={banned.length > 0}>
      {!banned.length ? <p className="text-soft">Ninguém está banido.</p> : <ul>{banned.map(({name, reason, by, at}) => <Player key={name} name={name} about={[reason === NO_REASON ? '' : reason, by && (CONSOLE.includes(by) ? 'pelo painel ou pelo console' : 'por ' + by), at > 0 && moment(at)].filter(Boolean).join(', ')}><Button small disabled={still} onClick={() => act('pardon', name)}>Desbanir</Button></Player>)}</ul>}</Block>
    {asking && <Ask asking={asking} players={data} busy={busy} close={() => setAsking(undefined)} send={async (name, reason) => { if (await act(asking.action, name, reason)) setAsking(undefined) }}/>}</>
}

function Player({name, about, tags, children}: {name: string, about?: string, tags?: ReactNode, children: ReactNode}) {
  const [open, setOpen] = useState(false)
  return <li className={LINE + ' min-h-14!'}><div className="min-w-0 flex-1 wrap-anywhere"><button type="button" className="group inline-flex max-w-full items-center gap-3.5 py-1 text-left" aria-haspopup="dialog" onClick={() => setOpen(true)}><Face name={name}/><span className="min-w-0"><b className="underline-offset-3 group-hover:underline">{name}</b>{about && <small className="mt-px block text-md text-faint">{about}</small>}</span></button></div>{tags}{children}{open && <SkinWindow name={name} close={() => setOpen(false)}/>}</li>
}

const List = ({title, note, aside, about, names, empty, children}: {title: string, note?: string, aside: ReactNode, about: ReactNode, names: string[], empty: string, children: (name: string) => ReactNode}) =>
  <Block title={title} note={note} aside={aside}><p className="text-soft">{about}</p>{names.length ? <ul className="mt-2">{names.map(name => <Player key={name} name={name}>{children(name)}</Player>)}</ul> : <p className="py-3.5 text-faint">{empty}</p>}</Block>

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
