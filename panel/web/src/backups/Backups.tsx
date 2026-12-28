import {Archive, CircleAlert, Download, LoaderCircle, Lock, LockOpen, Pencil, Plus, RotateCcw, Trash2} from 'lucide-react'
import {useState} from 'react'
import {go} from '../address'
import {api, backupLink} from '../api/client'
import type {Backup, Server} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {isRunning} from '../state'
import {ask, attempt, Button, Empty, Failed, Field, Heading, Input, Loading, Modal, More, Since, Toggle} from '../ui'
import {bytes, moment, size} from '../words'
import './backups.css'

/** As cópias dos arquivos de um servidor. */
export function BackupsPage({server}: {server: Server}) {
  const {id, name: called, install} = server, {data, error} = useWatch('backups', {server: id}, answer => answer?.making !== undefined || answer?.busy ? 1000 : 10_000) //enquanto um é feito, pergunta mais vezes
  const [sending, setSending] = useState(false), [opened, open] = useState<Backup | 'new'>(), making = data?.making, busy = sending || making !== undefined || !!data?.busy, on = isRunning(server)
  const run = async (action: () => Promise<unknown>, done = '') => {
    setSending(true)
    const good = await attempt(action, done)
    await refresh('backups', 'state')
    setSending(false)
    return good
  }
  async function restore({name, at}: Backup) {
    if (await ask('Restaurar este backup?', `Os arquivos de ${called} voltam a ser os de ${moment(at)}. O que existe agora some, e não volta: se quiser guardar, faça um backup antes.`, 'Restaurar', true, 'restaurar') && await run(() => api('restore', {server: id, name}))) go('servidor', id)
  }
  async function wipe({name, at}: Backup) {
    if (await ask('Apagar este backup?', `O backup de ${moment(at)} não volta mais.`, 'Apagar')) await run(() => api('dropbackup', {server: id, name}), 'Backup apagado.')
  }
  const label = (backup: Backup, part: {title?: string, locked?: boolean}, done: string) => run(() => api('labelbackup', {server: id, name: backup.name, title: backup.title, locked: backup.locked, ...part}), done)
  const free = data?.backups.filter(one => !one.locked).length
  return <div className="backups">
    <Heading title="Backups" about="Cópias de todos os arquivos do servidor, com o mundo. Fazer um não derruba ninguém."><Button look="main" icon={Plus} disabled={!data || busy || install === 'INSTALLING'} onClick={() => open('new')}>Novo backup</Button></Heading>
    {making !== undefined ? <div className="note" role="status"><LoaderCircle size={20} className="turning" aria-hidden/><p>Fazendo o backup, {size(making)} até agora.</p></div> : data?.error && <div className="note bad" role="status"><CircleAlert size={20} aria-hidden/><p>O último não deu certo: {data.error}</p></div>}
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : !data.backups.length ? <Empty icon={Archive}>Nenhum backup ainda. Na Agenda dá para fazer um todo dia.</Empty> : <section className="block"><table className="tight"><thead><tr><th>Nome</th><th>Tamanho</th><th>Criado</th><th/></tr></thead><tbody>{data.backups.map(backup => <tr key={backup.name}>
      <td><span className="which">{backup.locked ? <Lock size={18} aria-label="Travado"/> : <Archive size={18} aria-hidden/>}<span>{backup.title || 'Sem nome'}<small>{moment(backup.at)}{backup.locked && ', travado'}</small></span></span></td>
      <td data-name="Tamanho">{bytes(backup.size)}</td><td><Since at={backup.at}/></td>
      <td className="act"><More title="O que fazer com este backup"><a href={backupLink(id, backup.name)} download><Download size={17} aria-hidden/>Baixar</a>
        <button type="button" disabled={busy} onClick={() => open(backup)}><Pencil size={17} aria-hidden/>Mudar o nome</button>
        <button type="button" disabled={busy} onClick={() => label(backup, {locked: !backup.locked}, backup.locked ? 'Backup destravado.' : 'Backup travado: ninguém apaga.')}>{backup.locked ? <LockOpen size={17} aria-hidden/> : <Lock size={17} aria-hidden/>}{backup.locked ? 'Destravar' : 'Travar'}</button>
        <button type="button" className="bad" disabled={busy || on} title={on ? 'Desligue o servidor primeiro' : undefined} onClick={() => restore(backup)}><RotateCcw size={17} aria-hidden/>{on ? 'Restaurar, com ele desligado' : 'Restaurar'}</button>
        {!backup.locked && <button type="button" className="bad" disabled={busy} onClick={() => wipe(backup)}><Trash2 size={17} aria-hidden/>Apagar</button>}</More></td></tr>)}</tbody></table></section>}
    {data && data.backups.length > 0 && <p className="faint count">{free} de {data.kept} guardados: o mais velho sai quando entra outro, menos os travados. Eles estão na mesma máquina, então baixe um de vez em quando.</p>}
    {opened && <Label backup={opened === 'new' ? undefined : opened} busy={busy} close={() => open(undefined)} send={async (title, locked) => {
      if (opened === 'new' ? await run(() => api('makebackup', {server: id, title, locked})) : await label(opened, {title, locked}, 'Salvo.')) open(undefined)
    }}/>}
  </div>
}

/** O nome de um backup, novo ou já feito, e se ninguém pode apagar. */
function Label({backup, busy, send, close}: {backup?: Backup, busy: boolean, send: (title: string, locked: boolean) => Promise<void>, close: () => void}) {
  const [title, setTitle] = useState(backup?.title || ''), [locked, lock] = useState(!!backup?.locked)
  return <Modal className="slim" title={backup ? 'Mudar o backup' : 'Novo backup'} about={backup && moment(backup.at)} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button type="submit" form="labeling" look="main" disabled={busy}>{backup ? 'Salvar' : 'Fazer backup'}</Button></>}>
    <form id="labeling" onSubmit={event => { event.preventDefault(); void send(title.trim(), locked) }}><Field label="Nome" hint="Pode ficar vazio."><Input autoFocus maxLength={60} placeholder="Antes do evento" value={title} onChange={event => setTitle(event.target.value)}/></Field>
      <Toggle name="Travar" on={locked} change={() => lock(!locked)}>Não sai sozinho, e ninguém apaga enquanto estiver travado.</Toggle></form></Modal>
}
