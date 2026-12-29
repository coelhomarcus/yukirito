import {Copy, Link2, Undo2, Power, RefreshCw, RotateCw, Skull, Square} from 'lucide-react'
import {serverPath} from '../address'
import {api} from '../api/client'
import type {Server} from '../api/types'
import {Mark} from '../marks/Mark'
import {SubNav} from '../shell/SubNav'
import {isReady, isRunning, kindOf, status, useAddress, type Mood} from '../state'
import {Button, copy, Dot} from '../ui'
import {cx} from '../ui/looks'
import {duration, plural} from '../words'
import {act, useBusy, type Verb} from './actions'
import {briefly, playing} from './playing'
import {tabsOf} from './tabs'

/** The state, in the color of the words. */
export const TONES: Record<Mood, string> = {on: 'text-green', busy: 'text-yellow', fail: 'text-red', off: 'text-soft'}

/** What a server is, how it is and what turns it on and off, the same on all of its tabs, which are in the last line. @param now the open tab */
export function Header({server, now}: {server: Server, now: string}) {
  const {id, name, software, state, seconds, outdated, crashes, crashedBy} = server, people = playing(server), [mood, said] = status(server), steady = state === 'ON' && mood === 'on'
  return <header className="bg-card shadow-[inset_0_1px_var(--color-line)]"><div className="frame">
    <div className="flex items-center gap-x-4.5 gap-y-4 pt-5 pb-4 max-md:flex-wrap max-md:gap-x-3.5"><Mark className="max-md:size-12" software={software} size={56}/>
      <div className="min-w-0 flex-1"><h1 className="text-[27px] leading-tight wrap-anywhere max-md:text-xl">{name}</h1>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-md text-soft"><span className={cx('flex items-center gap-2', TONES[mood])} role="status"><Dot mood={mood}/>{steady ? `Ligado há ${duration(seconds)}` : said}</span>
          {steady && outdated && <span className="text-yellow">Falta reiniciar</span>}{people && <span className="text-ink">{people}</span>}{!!crashes && state === 'ON' && <span className="text-yellow">Caiu {plural(crashes, 'vez', 'vezes')} em 24 horas{crashedBy && ': ' + briefly(crashedBy)}</span>}<span>{kindOf(server)}</span><Address server={server}/></p></div>
      <Powers server={server}/></div>
    <SubNav label={'Partes do servidor ' + name} tabs={tabsOf(server).map(tab => [serverPath(id, tab.path), tab.name, tab.icon, tab.path === 'plugins' ? server.updates : undefined] as const)} now={serverPath(id, now)}/>
  </div></header>
}

/** Where the players enter, which a click copies. */
export function Address({server}: {server: Server}) {
  const address = useAddress()(server)
  return <button type="button" className="group/copy relative -mx-1.5 flex items-center gap-1.5 rounded-lg px-1.5 text-left text-ink transition-colors hover:bg-white/8 max-md:min-h-7" data-tip="Copiar o endereço" aria-label={`Copiar o endereço ${address}`} onClick={() => copy(address, 'Endereço copiado.')}>
    <Link2 className="flex-none text-faint" size={16} aria-hidden/><span className="wrap-anywhere">{address}{server.internal && <span className="text-faint">, só pelo proxy</span>}</span><Copy className="ml-0.5 flex-none text-faint transition-colors group-hover/copy:text-ink" size={14} aria-hidden/></button>
}

/** Only what can be done now: with it on, restarting and turning off, and with it off, turning on. */
function Powers({server}: {server: Server}) {
  const {id, state, install, leaving} = server, [busy, work] = useBusy(), off = !isRunning(server), ready = isReady(server), press = (action: Verb) => () => work(() => act(server, action))
  if (state === 'LOST' || install === 'INSTALLING' || off && install === 'READY' && !ready) return
  return <div className="flex gap-1.5 max-md:w-full max-md:*:flex-1">{install === 'FAILED' ? <Button icon={RefreshCw} disabled={busy} onClick={() => work(() => api('reinstall', {server: id}))}>Tentar de novo</Button>
    : off ? <Button look="go" icon={Power} disabled={busy} onClick={press('start')}>Ligar</Button>
    : state === 'STOPPING' ? <Button look="risky" icon={Skull} disabled={busy} onClick={press('kill')}>Encerrar à força</Button>
    : leaving ? <><Button icon={Undo2} disabled={busy} onClick={press('cancel')}>{leaving.action === 'stop' ? 'Não desligar' : 'Não reiniciar'}</Button><Button look="risky" icon={leaving.action === 'stop' ? Square : RotateCw} disabled={busy} onClick={press(leaving.action)}>{leaving.action === 'stop' ? 'Desligar agora' : 'Reiniciar agora'}</Button></>
    : <>{state === 'ON' && ready && <Button icon={RotateCw} disabled={busy} onClick={press('restart')}>Reiniciar</Button>}<Button look="risky" icon={Square} disabled={busy} onClick={press('stop')}>Desligar</Button></>}</div>
}
