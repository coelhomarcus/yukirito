import {Copy, RefreshCw, Trash2} from 'lucide-react'
import {useNavigate} from 'react-router'
import {HOME, serverPath} from '../address'
import {api} from '../api/client'
import type {Server} from '../api/types'
import {isRunning, kindOf} from '../state'
import {ask, Block, Button, copy, Field, Halves, Heading, Input, Pending, Since} from '../ui'
import {moment, plural} from '../words'
import {useBusy} from './actions'
import {change, useDetails, useDraft} from './changes'

/** The name, what is known about it, and what can't be undone. */
export function OptionsPage({server}: {server: Server}) {
  const {id, crashes, crashed} = server, {data} = useDetails(id)
  const facts: [string, string | undefined][] = [['Id', id], ['Programa', kindOf(server)], ['Compilação', data?.build], ['Java', data && String(data.java || data.needs || '')], ['Criado', data && moment(data.created)], ['EULA aceita', data?.eulaAt ? [data.eulaBy && 'por ' + data.eulaBy, 'em ' + moment(data.eulaAt)].filter(Boolean).join(' ') : undefined]]
  return <><Heading title="Ajustes"/><Halves>
    <div><Name server={server}/>
      <Block title="Informações" flush aside={<Button className="-mr-3.5" small look="quiet" icon={Copy} title="Copiar tudo" onClick={() => copy(facts.filter(one => one[1]).map(one => one.join(': ')).join('\n'))}/>}>
        <dl className="*:flex *:min-h-11.5 *:flex-wrap *:items-center *:justify-between *:gap-x-5 *:gap-y-0.5 *:border-line *:py-2.5 *:not-first:border-t [&_dd]:tabular-nums [&_dd]:wrap-anywhere [&_dt]:text-soft">{facts.map(([what, value]) => value && <div key={what}><dt>{what}</dt><dd>{value}</dd></div>)}
          <div><dt>Quedas em 24 horas</dt><dd className={crashes ? 'text-red' : undefined}>{crashes && crashed ? <>{plural(crashes, 'queda', 'quedas')}, a última <Since at={crashed}/></> : 'Nenhuma'}</dd></div></dl></Block></div>
    <div><Reinstall server={server}/><Delete server={server}/></div></Halves></>
}

function Name({server}: {server: Server}) {
  const {value: {name}, touched, busy, set, drop, save} = useDraft({name: server.name})
  return <Block title="Nome"><Field label="Como ele aparece no painel" hint="Os jogadores não veem este nome."><Input maxLength={40} autoComplete="off" value={name} onChange={event => set({name: event.target.value})}/></Field>
    {touched.length > 0 && <Pending busy={busy} drop={drop} save={() => save(() => change(server.id, {name}, 'Nome mudado.'))}/>}</Block>
}

function Reinstall({server}: {server: Server}) {
  const navigate = useNavigate(), [busy, work] = useBusy(), {id, name, install, software, version} = server, on = isRunning(server), own = software === 'custom'
  async function start() {
    if (await ask(`Reinstalar ${name}?`, 'O programa é baixado de novo, na mesma versão. O mundo, os plugins e as configurações ficam.', 'Reinstalar', false) && await work(() => api('reinstall', {server: id}))) navigate(serverPath(id))
  }
  return <Block title="Reinstalar"><p className="text-soft">{own ? 'Um jar próprio não se reinstala: envie outro server.jar em Arquivos.' : `Baixa de novo o programa da versão ${version}, com a compilação mais nova. O mundo, os plugins e as configurações ficam.${on ? ' Desligue o servidor primeiro.' : ''}`}</p>
    {!own && <Button className="mt-3.5" icon={RefreshCw} disabled={busy || on || install === 'INSTALLING' || !!server.busy} onClick={start}>Reinstalar</Button>}</Block>
}

function Delete({server}: {server: Server}) {
  const navigate = useNavigate(), [busy, work] = useBusy(), {id, name} = server
  async function wipe() {
    if (await ask(`Apagar ${name}?`, 'O mundo, os arquivos e os backups dele são apagados, e não voltam mais. Se ele está ligado, os jogadores caem.', 'Apagar para sempre', true, name) && await work(() => api('delete', {server: id, name}), 'Servidor apagado.')) navigate(HOME)
  }
  return <Block title="Apagar"><p className="text-soft">Apaga o mundo, os arquivos e os backups. Não tem volta: baixe antes o que quiser guardar.</p><Button className="mt-3.5" look="risky" icon={Trash2} disabled={busy || !!server.busy || server.state === 'LOST'} onClick={wipe}>Apagar o servidor</Button></Block>
}
