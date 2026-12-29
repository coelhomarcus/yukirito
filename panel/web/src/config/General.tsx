import {Copy, CopyPlus, Trash2} from 'lucide-react'
import {useState} from 'react'
import {useNavigate} from 'react-router'
import {HOME} from '../address'
import {api} from '../api/client'
import type {Server} from '../api/types'
import {ask, Block, Button, copy, Field, Input, Pending, Since} from '../ui'
import {moment, plural} from '../words'
import {useBusy} from '../servers/actions'
import {Duplicate} from '../servers/Duplicate'
import {change, useDetails, useDraft} from './changes'
import {ExportBlock} from './Export'

/** The name, what is known about it, and what can't be undone. */
export function GeneralPage({server}: {server: Server}) {
  const {id, crashes, crashed, crashedBy} = server, {data} = useDetails(id), [opened, open] = useState(false)
  const facts: [string, string | undefined][] = [['Id', id], ['Criado', data && moment(data.created)], ['EULA aceita', data?.eulaAt ? [data.eulaBy && 'por ' + data.eulaBy, 'em ' + moment(data.eulaAt)].filter(Boolean).join(' ') : undefined]]
  return <><Name server={server}/>
      <Block title="Informações" flush aside={<Button className="-mr-3.5" small look="quiet" icon={Copy} title="Copiar tudo" onClick={() => copy(facts.filter(one => one[1]).map(one => one.join(': ')).join('\n'))}/>}>
        <dl className="*:flex *:min-h-11.5 *:flex-wrap *:items-center *:justify-between *:gap-x-5 *:gap-y-0.5 *:border-line *:py-2.5 *:not-first:border-t [&_dd]:tabular-nums [&_dd]:wrap-anywhere [&_dt]:text-soft">{facts.map(([what, value]) => value && <div key={what}><dt>{what}</dt><dd>{value}</dd></div>)}
          <div><dt>Quedas em 24 horas</dt><dd className={crashes ? 'text-right text-red max-md:text-left' : undefined}>{crashes && crashed ? <>{plural(crashes, 'queda', 'quedas')}, a última <Since at={crashed}/>{crashedBy && <span className="block text-md text-soft">{crashedBy}</span>}</> : 'Nenhuma'}</dd></div></dl></Block>
    <Block title="Duplicar"><p className="max-w-[75ch] text-soft">Cria outro servidor igual, com o mundo e tudo, para testar um plugin ou uma versão nova sem mexer neste.</p><Button className="mt-3.5" icon={CopyPlus} disabled={server.install !== 'READY' || !!server.busy || server.state === 'LOST'} onClick={() => open(true)}>Duplicar o servidor</Button></Block>
    <ExportBlock server={server}/>
    {opened && <Duplicate server={server} close={() => open(false)}/>}
    <Delete server={server}/></>
}

function Name({server}: {server: Server}) {
  const {value: {name}, touched, busy, set, drop, save} = useDraft({name: server.name})
  return <Block title="Nome"><Field label="Como ele aparece no painel" hint="Os jogadores não veem este nome."><Input shape="h-11 w-full max-w-120 rounded-field px-4" maxLength={40} autoComplete="off" value={name} onChange={event => set({name: event.target.value})}/></Field>
    {touched.length > 0 && <Pending busy={busy} drop={drop} save={() => save(() => change(server.id, {name}, 'Nome mudado.'))}/>}</Block>
}

function Delete({server}: {server: Server}) {
  const navigate = useNavigate(), [busy, work] = useBusy(), {id, name} = server
  async function wipe() {
    if (await ask(`Apagar ${name}?`, 'O mundo, os arquivos e os backups dele são apagados, e não voltam mais. Se ele está ligado, os jogadores caem.', 'Apagar para sempre', true, name) && await work(() => api('delete', {server: id, name}), 'Servidor apagado.')) navigate(HOME)
  }
  return <Block title="Apagar"><p className="text-soft">Apaga o mundo, os arquivos e os backups. Não tem volta: antes, exporte o que quiser guardar.</p><Button className="mt-3.5" look="risky" icon={Trash2} disabled={busy || !!server.busy || server.state === 'LOST'} onClick={wipe}>Apagar o servidor</Button></Block>
}
