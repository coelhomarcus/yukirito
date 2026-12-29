import {Monitor, Smartphone} from 'lucide-react'
import {useState} from 'react'
import {api} from '../api/client'
import type {OpenSession} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {ask, attempt, Block, Button, Failed, Glyph, Loading, Since, Tag} from '../ui'
import {LINE} from '../ui/looks'
import {moment} from '../words'

/** Where one is in with this account, and what ends each. */
export function Sessions() {
  const {data, error} = useWatch('sessions', {}, 30_000), [busy, setBusy] = useState(false), all = data?.sessions || []
  async function end(done: string, id?: number) {
    setBusy(true)
    await attempt(() => api('endsession', {...id !== undefined && {id}}), done)
    await refresh('sessions')
    setBusy(false)
  }
  const others = async () => { if (await ask('Encerrar as outras sessões?', 'Todos os outros aparelhos saem do painel, e precisam entrar de novo. Este continua.', 'Encerrar as outras')) await end('As outras sessões acabaram.') }
  return <Block title="Sessões abertas" note={data && all.length} flush aside={all.length > 1 && <Button small disabled={busy} onClick={others}>Encerrar as outras</Button>}>
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : <ul>{all.map(one => <One key={one.id} one={one} busy={busy} end={() => end('Sessão encerrada.', one.id)}/>)}</ul>}
    <p className="mt-3 text-md text-faint">Cada uma acaba sozinha 7 dias depois de entrar. Não reconhece alguma? Encerre e troque a senha.</p></Block>
}

const One = ({one: {browser, ip, since, seen, own}, busy, end}: {one: OpenSession, busy: boolean, end: () => void}) => <li className={LINE + ' min-h-17! max-md:flex-wrap max-md:py-3!'}><Glyph icon={/iPhone|iPad|Android/.test(browser) ? Smartphone : Monitor}/>
  <div className="min-w-0 flex-1 wrap-anywhere"><b className="font-medium">{browser || 'Navegador ainda não visto'}</b><small className="block text-md text-faint">{[ip && 'IP ' + ip, 'entrou em ' + moment(since)].filter(Boolean).join(', ')}{!own && <>, usada <Since at={seen}/></>}</small></div>
  {own ? <Tag tone="on">Esta</Tag> : <Button small disabled={busy} onClick={end}>Encerrar</Button>}</li>
