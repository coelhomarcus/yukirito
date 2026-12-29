// The servers in the list: one by itself, in a card, and one of a network, in a line of the card of the network.
import {Power, RefreshCw, RotateCw, Skull, Square, Undo2} from 'lucide-react'
import {Link} from 'react-router'
import {serverPath} from '../address'
import {api} from '../api/client'
import type {Server} from '../api/types'
import {Mark} from '../marks/Mark'
import {act, useBusy, type Verb} from '../servers/actions'
import {playing} from '../servers/playing'
import {Address, TONES} from '../servers/Header'
import {installing, isAlive, isReady, isRunning, kindOf, status, whyDown, type Mood} from '../state'
import {Button, Choice, Dot, More} from '../ui'
import {Meter} from '../ui/Gauge'
import {cx} from '../ui/looks'
import {size} from '../words'

/** What is clicked stays above what covers the whole card. */
export const ABOVE = 'relative flex-none'
/** What covers the card, so that all of it answers the click. */
export const COVER = 'before:absolute before:inset-0 before:rounded-[inherit] focus-visible:outline-none focus-visible:before:outline-2 focus-visible:before:outline-offset-2 focus-visible:before:outline-ink'
/** What each card has: its mark, its name with what it is, how much it uses and its buttons. */
export const CARD = 'group relative flex items-center gap-x-4.5 gap-y-3.5 pr-5 pl-4 transition-colors hover:bg-raised has-[[data-open]]:z-3 max-md:flex-wrap max-md:gap-x-3.5 max-md:pr-4'
export const FACTS = 'flex flex-wrap items-center gap-x-4 gap-y-0.5 text-md text-soft'

/** A server: what it is, where the players enter and, with it on, how much RAM it uses. The mark of one that is off is dimmed. How it is only shows when it isn't what its group already says. */
export function Card({server}: {server: Server}) {
  const {id, name, software, install, state} = server, why = whyDown(server), [mood, said] = status(server), people = playing(server)
  const plain = state === 'LOST' || install === 'INSTALLING' || mood === 'off' || mood === 'on' && !server.outdated
  return <div className={CARD + ' min-h-20 rounded-surface bg-card py-3.5'}>
    <Mark className={cx('transition-opacity duration-250', mood === 'off' && 'opacity-50 group-hover:opacity-100')} software={software} size={48}/>
    <div className="min-w-0 flex-1"><Link className={'block rounded-surface text-lg leading-tight font-medium tracking-name wrap-anywhere ' + COVER} to={serverPath(id)}>{name}</Link>
      <div className={'mt-1 ' + FACTS}>{!plain && <Said mood={mood}>{said}</Said>}{people && <span className={cx(!!server.players && 'text-ink')}>{people}</span>}<span>{kindOf(server)}</span><Address server={server}/></div>
      {why && <p className="mt-1.5 text-md wrap-anywhere text-soft">{why}</p>}</div>
    <Using server={server}/><Powers server={server}/>
  </div>
}

/** A server inside its network. Its address is only a port: who plays enters by the proxy. */
export function Line({server}: {server: Server}) {
  const {id, name, software, proxy, port, internal} = server, why = whyDown(server), [mood, said] = status(server), people = playing(server)
  return <li className={CARD + ' min-h-15 border-t border-line py-2 last:rounded-b-surface'}>
    <span className="grid w-12 flex-none place-items-center"><Mark className={cx('transition-opacity duration-250', mood === 'off' && 'opacity-50 group-hover:opacity-100')} software={software} size={32}/></span>
    <div className="min-w-0 flex-1"><Link className={'block w-fit font-medium wrap-anywhere ' + COVER} to={serverPath(id)}>{name}</Link>
      <div className={FACTS}><Said mood={mood}>{said}</Said>{people && <span className={cx(!!server.players && 'text-ink')}>{people}</span>}<span className="max-md:hidden">{kindOf(server)}</span><span>{proxy ? 'Entrada dos jogadores' : `Porta ${port}${internal ? '' : ', aberta para fora'}`}</span></div>
      {why && <p className="mt-0.5 text-md wrap-anywhere text-soft">{why}</p>}</div>
    <Using server={server} small/><Powers server={server} small/>
  </li>
}

export const Said = ({mood, children}: {mood: Mood, children: string}) => <span className={cx('flex items-center gap-[7px]', TONES[mood])}><Dot mood={mood}/>{children}</span>

/** How far its installation is or, with it on, how much RAM it uses. */
function Using({server, small}: {server: Server, small?: boolean}) {
  const step = installing(server), {memory, limit} = server
  return step ? <Use name={step.name} value={step.value} of={step.of} part={step.part} whole={step.whole} small={small}/> : isAlive(server) && <Memory used={memory} limit={limit} small={small}/>
}
/** On the phone, the one of a network only shows the RAM of the whole of it. */
export const Memory = ({used, limit, small}: {used: number, limit: number, small?: boolean}) => <Use name="Memória RAM" value={size(used)} of={'de ' + size(limit)} part={used} whole={limit} small={small} className={small ? 'max-md:hidden' : ''}/>

/** How much of something is used or done. On the phone it goes to the line below, with the whole width. */
const Use = ({name, value, of, part, whole, small, className}: {name: string, value: string, of?: string, part?: number, whole?: number, small?: boolean, className?: string}) => <div className={cx('w-60 flex-none text-md text-soft tabular-nums max-md:order-1 max-md:w-full', className)}><p className="flex justify-between gap-3">{name}<span className="text-right"><span className="text-ink">{value}</span> {of}</span></p><Meter className={cx(small ? 'mt-1.5 h-1' : 'mt-2 h-1.5', 'group-hover:bg-lit')} part={part} whole={whole} label={name}/></div>

/** Only what can be done now with it. */
function Powers({server, small}: {server: Server, small?: boolean}) {
  const {id, name, install, state} = server, [busy, work] = useBusy(), press = (action: Verb) => () => work(() => act(server, action))
  if (install === 'FAILED') return <Button className={cx(ABOVE, 'group-hover:bg-hover')} small={small} icon={RefreshCw} disabled={busy} onClick={() => work(() => api('reinstall', {server: id}))}>Tentar de novo</Button>
  if (install !== 'READY' || state === 'LOST') return
  if (!isRunning(server)) return isReady(server) && <Button className={ABOVE} look="go" small={small} icon={Power} disabled={busy} onClick={press('start')}>Ligar</Button>
  return <More className={ABOVE} title={'Mais de ' + name}>{server.leaving && <Choice icon={Undo2} disabled={busy} onClick={press('cancel')}>{server.leaving.action === 'stop' ? 'Não desligar' : 'Não reiniciar'}</Choice>}{state === 'ON' && isReady(server) && <Choice icon={RotateCw} disabled={busy} onClick={press('restart')}>Reiniciar</Choice>}{state === 'STOPPING' ? <Choice icon={Skull} bad disabled={busy} onClick={press('kill')}>Encerrar à força</Choice> : <Choice icon={Square} bad disabled={busy} onClick={press('stop')}>Desligar</Choice>}</More>
}
