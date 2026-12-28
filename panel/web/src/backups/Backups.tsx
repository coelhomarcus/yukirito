import {Archive, CircleAlert, Download, LoaderCircle, Lock, LockOpen, Pencil, Plus, RotateCcw, Trash2} from 'lucide-react'
import {useState} from 'react'
import {useNavigate} from 'react-router'
import {serverPath} from '../address'
import {api, backupLink} from '../api/client'
import type {Backup, Server} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {isRunning} from '../state'
import {ask, attempt, Button, Cell, Choice, Empty, Failed, Field, Heading, Input, Loading, Modal, More, Note, Row, Since, Table, Toggle} from '../ui'
import {SURFACE} from '../ui/looks'
import {bytes, moment, size} from '../words'

/** The copies of the files of a server. */
export function BackupsPage({server}: {server: Server}) {
  const {id, name: called, install} = server, {data, error} = useWatch('backups', {server: id}, answer => answer?.making !== undefined || answer?.busy ? 1000 : 10_000) //while one is being made, it asks more often
  const [sending, setSending] = useState(false), [opened, open] = useState<Backup | 'new'>(), making = data?.making, navigate = useNavigate(), busy = sending || making !== undefined || !!data?.busy, on = isRunning(server)
  const run = async (action: () => Promise<unknown>, done = '') => {
    setSending(true)
    const good = await attempt(action, done)
    await refresh('backups', 'state')
    setSending(false)
    return good
  }
  async function restore({name, at}: Backup) {
    if (await ask('Restaurar este backup?', `Os arquivos de ${called} voltam a ser os de ${moment(at)}. O que existe agora some, e não volta: se quiser guardar, faça um backup antes.`, 'Restaurar', true, 'restaurar') && await run(() => api('restore', {server: id, name}))) navigate(serverPath(id))
  }
  async function wipe({name, at}: Backup) {
    if (await ask('Apagar este backup?', `O backup de ${moment(at)} não volta mais.`, 'Apagar')) await run(() => api('dropbackup', {server: id, name}), 'Backup apagado.')
  }
  const label = (backup: Backup, part: {title?: string, locked?: boolean}, done: string) => run(() => api('labelbackup', {server: id, name: backup.name, title: backup.title, locked: backup.locked, ...part}), done)
  return <>
    <Heading part title="Backups" about="Cópias de todos os arquivos do servidor, com o mundo. Fazer um não derruba ninguém."><Button look="main" icon={Plus} disabled={!data || busy || install === 'INSTALLING'} onClick={() => open('new')}>Novo backup</Button></Heading>
    {making !== undefined ? <Note icon={LoaderCircle} turning role="status">Fazendo o backup, {size(making)} até agora.</Note> : data?.error && <Note tone="bad" icon={CircleAlert} role="status">O último não deu certo: {data.error}</Note>}
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : !data.backups.length ? <Empty icon={Archive}>Nenhum backup ainda. Na Agenda dá para fazer um todo dia.</Empty> : <section className={SURFACE}><Table tall="[--row:60px]" names={['Nome', 'Tamanho', 'Criado', '']}>{data.backups.map(backup => <Row key={backup.name}>
      <Cell><span className="flex items-center gap-3.5 font-medium [&>svg]:flex-none [&>svg]:text-faint">{backup.locked ? <Lock size={18} aria-label="Protegido de apagar"/> : <Archive size={18} aria-hidden/>}<span>{backup.title || 'Sem nome'}<small className="block text-md font-normal text-faint">{moment(backup.at)}{backup.locked && ', protegido de apagar'}</small></span></span></Cell>
      <Cell name="Tamanho">{bytes(backup.size)}</Cell><Cell><Since at={backup.at}/></Cell>
      <Cell act><More title="O que fazer com este backup"><Choice icon={Download} href={backupLink(id, backup.name)}>Baixar</Choice>
        <Choice icon={Pencil} disabled={busy} onClick={() => open(backup)}>Mudar o nome</Choice>
        <Choice icon={backup.locked ? LockOpen : Lock} disabled={busy} onClick={() => label(backup, {locked: !backup.locked}, backup.locked ? 'Já pode ser apagado.' : 'Backup protegido: ninguém apaga.')}>{backup.locked ? 'Permitir apagar' : 'Proteger de apagar'}</Choice>
        <Choice icon={RotateCcw} bad disabled={busy || on} title={on ? 'Desligue o servidor primeiro' : undefined} onClick={() => restore(backup)}>{on ? 'Restaurar, com ele desligado' : 'Restaurar'}</Choice>
        {!backup.locked && <Choice icon={Trash2} bad disabled={busy} onClick={() => wipe(backup)}>Apagar</Choice>}</More></Cell></Row>)}</Table></section>}
    {data && data.backups.length > 0 && <p className="mt-3.5 text-md text-faint">Ficam os {data.kept} mais novos, sem contar os protegidos. Todos estão na mesma máquina que o servidor, então baixe um de vez em quando.</p>}
    {opened && <Label backup={opened === 'new' ? undefined : opened} busy={busy} close={() => open(undefined)} send={async (title, locked) => {
      if (opened === 'new' ? await run(() => api('makebackup', {server: id, title, locked})) : await label(opened, {title, locked}, 'Salvo.')) open(undefined)
    }}/>}
  </>
}

/** The name of a backup, new or already made, and if nobody can erase it. */
function Label({backup, busy, send, close}: {backup?: Backup, busy: boolean, send: (title: string, locked: boolean) => Promise<void>, close: () => void}) {
  const [title, setTitle] = useState(backup?.title || ''), [locked, lock] = useState(!!backup?.locked)
  return <Modal size="slim" title={backup ? 'Mudar o backup' : 'Novo backup'} about={backup && moment(backup.at)} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button type="submit" form="labeling" look="main" disabled={busy}>{backup ? 'Salvar' : 'Fazer backup'}</Button></>}>
    <form id="labeling" className="grid grid-cols-1 gap-4.5" onSubmit={event => { event.preventDefault(); void send(title.trim(), locked) }}><Field label="Nome" hint="Pode ficar vazio."><Input autoFocus maxLength={60} placeholder="Antes do evento" value={title} onChange={event => setTitle(event.target.value)}/></Field>
      <Toggle boxed name="Proteger de apagar" on={locked} change={() => lock(!locked)}>Não sai sozinho, e ninguém apaga enquanto estiver protegido.</Toggle></form></Modal>
}
