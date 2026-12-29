import {Archive, CircleAlert, CopyPlus, Download, LoaderCircle, Lock, LockOpen, Pencil, Plus, RotateCcw, Trash2} from 'lucide-react'
import {useState} from 'react'
import {Link, useNavigate} from 'react-router'
import {serverPath} from '../address'
import {near} from '../agenda/plan'
import {api, backupLink} from '../api/client'
import type {Backup, Server} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {Duplicate} from '../servers/Duplicate'
import {isRunning} from '../state'
import {ask, attempt, Block, Button, Choice, Choices, Empty, Failed, Field, Glyph, Heading, Input, Loading, Modal, More, Note, Since, Toggle} from '../ui'
import {Gauge} from '../ui/Gauge'
import {AT_END, buttonLook, cx, LINE, LINK, SURFACE} from '../ui/looks'
import {bytes, moment, plural, size} from '../words'

/** The copies of the files of a server. */
export function BackupsPage({server}: {server: Server}) {
  const {id, name: called, install} = server, {data, error} = useWatch('backups', {server: id}, answer => answer?.making !== undefined || answer?.busy ? 1000 : 10_000) //while one is being made, it asks more often
  const [sending, setSending] = useState(false), [opened, open] = useState<Backup | 'new'>(), [copied, copyFrom] = useState<string>(), making = data?.making, navigate = useNavigate(), busy = sending || making !== undefined || !!data?.busy, on = isRunning(server)
  const run = async (action: () => Promise<unknown>, done = '') => {
    setSending(true)
    const good = await attempt(action, done)
    await refresh('backups', 'state')
    setSending(false)
    return good
  }
  async function restore({name, at, world}: Backup) {
    if (await ask(world ? 'Restaurar o mundo?' : 'Restaurar este backup?', `${world ? `O mundo de ${called} volta a ser o de ${moment(at)}. Os plugins, os mods e as configurações ficam como estão. O mundo de` : `Os arquivos de ${called} voltam a ser os de ${moment(at)}. O que existe`} agora some, e não volta: se quiser guardar, faça um backup antes.`, 'Restaurar', true, 'restaurar') && await run(() => api('restore', {server: id, name}))) navigate(serverPath(id))
  }
  async function wipe({name, at}: Backup) {
    if (await ask('Apagar este backup?', `O backup de ${moment(at)} não volta mais.`, 'Apagar')) await run(() => api('dropbackup', {server: id, name}), 'Backup apagado.')
  }
  const label = (backup: Backup, part: {title?: string, locked?: boolean}, done: string) => run(() => api('labelbackup', {server: id, name: backup.name, title: backup.title, locked: backup.locked, ...part}), done)
  const all = data?.backups || [], locked = all.filter(one => one.locked), loose = all.filter(one => !one.locked && !one.world), worlds = all.filter(one => !one.locked && one.world), last = all.reduce<Backup | undefined>((best, one) => best && best.at > one.at ? best : one, undefined)
  const {data: agenda} = useWatch('agenda', {server: id}, 30_000), marked = agenda?.schedules.filter(one => one.active && one.next && one.tasks.some(task => task.action === 'BACKUP' || task.action === 'WORLD')).sort((a, b) => a.next! - b.next!)[0]
  const list = (those: Backup[]) => <ul>{those.map(backup => <Item key={backup.name} server={id} backup={backup} busy={busy} on={on} rename={() => open(backup)} restore={() => restore(backup)} wipe={() => wipe(backup)} duplicate={() => copyFrom(backup.name)} lock={() => label(backup, {locked: !backup.locked}, backup.locked ? 'Já pode ser apagado.' : 'Backup protegido: ninguém apaga.')}/>)}</ul>
  return <>
    <Heading part title="Backups" about={server.proxy ? 'Cópias de todos os arquivos do servidor. Fazer um não derruba ninguém.' : 'Cópias do servidor inteiro ou só do mundo. Fazer um não derruba ninguém.'}><Button look="main" icon={Plus} disabled={!data || busy || install === 'INSTALLING'} onClick={() => open('new')}>Novo backup</Button></Heading>
    {making !== undefined ? <Note icon={LoaderCircle} turning role="status">{data?.copying ? 'Copiando para outro servidor' : data?.exporting ? 'Exportando o servidor' : 'Fazendo o backup'}, {size(making)} até agora.</Note> : data?.error && <Note tone="bad" icon={CircleAlert} role="status">O último não deu certo: {data.error}</Note>}
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : <div className="grid grid-cols-1 gap-gap">
      <section className={cx(SURFACE, 'grid grid-cols-3 gap-x-8 gap-y-5 max-md:grid-cols-1')} aria-label="Resumo">
        <Gauge name="Último backup" value={last ? <Since at={last.at}/> : 'Nenhum'} note={last ? moment(last.at) : 'Se algo der errado, não há para onde voltar'}/>
        <Gauge name="Próximo automático" value={marked ? near(marked.next!) : 'Nenhum'} note={marked ? <Link className={LINK} to={serverPath(id, 'agenda/' + marked.id)}>{marked.name}</Link> : agenda && <Link className={LINK} to={serverPath(id, 'agenda') + '?novo=BACKUP'}>Marcar um todo dia</Link>}/>
        <Gauge name="Espaço em disco dos backups" value={bytes(all.reduce((sum, one) => sum + one.size, 0))} note={plural(all.length, 'backup', 'backups') + ', na mesma máquina do servidor'}/></section>
      {loose.length > 0 && <Block title="Do servidor inteiro" note={`${loose.length} de ${data.kept}. Quando passar disso, o mais velho sai sozinho`} flush>{list(loose)}</Block>}
      {worlds.length > 0 && <Block title="Só do mundo" note={`${worlds.length} de ${data.kept}. Quando passar disso, o mais velho sai sozinho`} flush>{list(worlds)}</Block>}
      {locked.length > 0 && <Block title="Protegidos" note="não saem sozinhos, e ninguém apaga" flush>{list(locked)}</Block>}
      {!all.length && making === undefined && <Empty icon={Archive}>Nenhum backup ainda.</Empty>}
      {all.length > 0 && <p className="text-md text-faint">Se a máquina se perder, os backups vão junto: baixe um de vez em quando e guarde em outro lugar.</p>}</div>}
    {copied && <Duplicate server={server} backup={copied} close={() => copyFrom(undefined)}/>}
    {opened && <Label whole={server.proxy} backup={opened === 'new' ? undefined : opened} busy={busy} close={() => open(undefined)} send={async (title, locked, world) => {
      if (opened === 'new' ? await run(() => api('makebackup', {server: id, title, locked, ...world && {world}})) : await label(opened, {title, locked}, 'Salvo.')) open(undefined)
    }}/>}
  </>
}

/** A backup, with what is done the most in sight: taking it out of the machine and going back to it. */
function Item({server, backup, busy, on, rename, restore, wipe, lock, duplicate}: {server: string, backup: Backup, busy: boolean, on: boolean, rename: () => void, restore: () => void, wipe: () => void, lock: () => void, duplicate: () => void}) {
  const {name, title, at, size, locked, world} = backup
  return <li className={LINE + ' min-h-18! has-[[data-open]]:relative has-[[data-open]]:z-3 max-md:flex-wrap max-md:py-3.5!'}><Glyph icon={locked ? Lock : Archive}/>
    <div className="min-w-0 flex-1 wrap-anywhere"><b>{title || 'Sem nome'}</b><small className="block text-md text-faint">{world && locked && 'Só do mundo, '}{moment(at)}, <Since at={at}/></small></div><span className="w-24 flex-none text-right text-soft tabular-nums max-md:w-auto">{bytes(size)}</span>
    <div className="flex items-center gap-2 max-md:order-1 max-md:w-full max-md:*:flex-1"><a className={buttonLook({small: true})} href={backupLink(server, name)} download><Download size={16} aria-hidden/>Baixar</a><Button small icon={RotateCcw} disabled={busy || on} data-tip={on ? 'Desligue o servidor primeiro' : undefined} onClick={restore}>Restaurar</Button></div>
    <More className={'relative ' + AT_END} title={'Mais de ' + (title || moment(at))}><Choice icon={Pencil} disabled={busy} onClick={rename}>Mudar o nome</Choice><Choice icon={locked ? LockOpen : Lock} disabled={busy} onClick={lock}>{locked ? 'Permitir apagar' : 'Proteger de apagar'}</Choice>{!world && <Choice icon={CopyPlus} disabled={busy} onClick={duplicate}>Criar servidor com ele</Choice>}
      {on && <Choice icon={RotateCcw} disabled>Para restaurar, desligue o servidor</Choice>}{!locked && <Choice icon={Trash2} bad disabled={busy} onClick={wipe}>Apagar</Choice>}</More></li>
}

/** The name of a backup, new or already made, and if nobody can erase it. A new one also says what goes in it. @param whole there is no world, and it is of everything */
function Label({backup, whole, busy, send, close}: {backup?: Backup, whole?: boolean, busy: boolean, send: (title: string, locked: boolean, world: boolean) => Promise<void>, close: () => void}) {
  const [title, setTitle] = useState(backup?.title || ''), [locked, lock] = useState(!!backup?.locked), [world, setWorld] = useState(false)
  return <Modal size="slim" title={backup ? 'Mudar o backup' : 'Novo backup'} about={backup && moment(backup.at)} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button type="submit" form="labeling" look="main" disabled={busy}>{backup ? 'Salvar' : 'Fazer backup'}</Button></>}>
    <form id="labeling" className="grid grid-cols-1 gap-4.5" onSubmit={event => { event.preventDefault(); void send(title.trim(), locked, world) }}>{!backup && !whole && <Field group label="O que copiar" hint={world ? 'O mundo, com o Nether, o End e o que os jogadores têm. Menor e mais rápido.' : 'O mundo, os plugins, os mods e as configurações.'}><Choices label="O que copiar" options={[[false, 'Servidor inteiro'], [true, 'Só o mundo']]} value={world} change={setWorld}/></Field>}<Field label="Nome" hint="Pode ficar vazio."><Input autoFocus maxLength={60} placeholder="Antes do evento" value={title} onChange={event => setTitle(event.target.value)}/></Field>
      <Toggle boxed name="Proteger de apagar" on={locked} change={() => lock(!locked)}>Não sai sozinho, e ninguém apaga enquanto estiver protegido.</Toggle></form></Modal>
}
