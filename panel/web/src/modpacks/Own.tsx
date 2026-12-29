import {CircleAlert, Package, RefreshCw} from 'lucide-react'
import {useEffect, useState, type ReactNode} from 'react'
import {Link} from 'react-router'
import {PROGRAMS} from '../addons/filters'
import {RELEASES} from '../addons/parts'
import {Changes, Unfold} from '../addons/Update'
import {api} from '../api/client'
import type {PackRelease, SentPack, Server} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {useBusy} from '../servers/actions'
import {installing, isRunning} from '../state'
import {Block, Button, Field, Glyph, Modal, Note, Select} from '../ui'
import {Meter} from '../ui/Gauge'
import {moment, plural} from '../words'
import {packPath} from './Packs'
import {SendPack} from './Send'

/** The modpack of a server, and the way to a newer version of it. */
export function OwnPack({server}: {server: Server}) {
  const {id, busy} = server, pack = server.pack!, {data} = useWatch('upgrades', {server: id}, 600_000), [open, setOpen] = useState(false), [sent, setSent] = useState<SentPack>(), step = installing(server), next = data?.releases.find(one => one.id === data.choice), held = !!busy
  useEffect(() => { if (!held) void Promise.all([refresh('addons'), refresh('upgrades')]) }, [held, pack.version])
  return <><Block title="Modpack">
      <div className="flex items-center gap-3.5 max-md:flex-wrap"><Glyph icon={Package}/><div className="min-w-0 flex-1 wrap-anywhere">{pack.own ? <b>{pack.title}</b> : <Link className="font-medium underline-offset-3 hover:underline" to={packPath(pack.slug)}>{pack.title}</Link>}
          <small className="block text-md text-faint" role="status">Versão {pack.version}{step ? `. ${busy}, ${step.value} ${step.of || ''}` : busy ? `. ${busy}` : pack.own ? '. Enviado por você' : data && (next ? `. Já saiu a ${next.version}` : ', a mais nova para este servidor')}</small></div>
        {next && !held && <Button icon={RefreshCw} className="max-md:w-full" onClick={() => setOpen(true)}>Atualizar o modpack</Button>}
        {pack.own && !held && <SendPack className="max-md:w-full" done={setSent}>Enviar outra versão</SendPack>}</div>
      {step && <Meter className="mt-4 h-1.5" part={step.part} whole={step.whole} label="Quanto já baixou"/>}
      {data?.error && !held && <Note className="mt-4" tone="bad" icon={CircleAlert} role="status">{data.error}</Note>}</Block>
    {open && next && <FromCatalogue server={server} releases={data!.releases} first={next} close={() => setOpen(false)}/>}
    {sent && <Upgrade server={server} next={sent} to={{own: sent.id}} close={() => setSent(undefined)}>{sent.title !== pack.title && <Note className="" tone="warn" icon={CircleAlert}>O que você enviou se chama {sent.title}, e o do servidor, {pack.title}. Confira se é o mesmo.</Note>}
      <p>É para o {PROGRAMS[sent.software]} {sent.minecraft}, com {plural(sent.mods, 'mod', 'mods')}.</p></Upgrade>}</>
}

/** @param first the one already chosen */
function FromCatalogue({server, releases, first, close}: {server: Server, releases: PackRelease[], first: PackRelease, close: () => void}) {
  const [picked, pick] = useState(first.id), release = releases.find(one => one.id === picked) || first
  return <Upgrade server={server} next={release} to={{release: release.id}} close={close}><div><Field label="Versão do modpack" hint={`De ${moment(release.at)}.${release.type === 'release' ? '' : ' Ainda está em teste e pode ter erros.'}`}><Select options={releases.map(one => [one.id, `${one.version}, Minecraft ${one.minecraft}${RELEASES[one.type] && `, ${RELEASES[one.type].toLowerCase()}`}`] as const)} value={release.id} change={pick}/></Field>
    <Unfold key={release.id} name={`O que mudou desde a ${server.pack!.version}`} className="mt-1 text-md"><Changes server={server.id} release={release.id}/></Unfold></div></Upgrade>
}

/** What changes and what stays, before it begins. @param to what is asked for @param children how it was chosen */
function Upgrade({server, next, to, close, children}: {server: Server, next: {version: string, minecraft: string}, to: {release: string} | {own: string}, close: () => void, children: ReactNode}) {
  const {id, name, version} = server, pack = server.pack!, [busy, work] = useBusy(), on = isRunning(server)
  async function send() {
    if (!await work(() => api('upgrade', {server: id, ...to}))) return
    await refresh('state')
    close()
  }
  return <Modal size="slim" title="Atualizar o modpack" about={`${pack.title}, em ${name}`} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button look="main" disabled={busy || on} onClick={send}>Atualizar para a {next.version}</Button></>}>
    <div className="grid grid-cols-1 gap-5">
      {on && <Note className="" tone="warn">Desligue o servidor primeiro.</Note>}
      {children}
      {next.minecraft !== version && <Note className="" tone="warn" icon={CircleAlert}>O Minecraft passa da {version} para a {next.minecraft}. O mundo é convertido ao ligar, e só volta para a {version} pelo backup.</Note>}
      <ul className="grid gap-2 text-soft"><li>Antes de tudo, é feito um backup. Se algo falhar, o servidor volta sozinho a ele.</li><li>O mundo, os mods que você pôs e as configurações que mudaram aqui ficam.</li>{pack.needed && <li>Depois, quem joga instala a mesma versão no próprio Minecraft{pack.own && ', pelo Pacote para quem joga'}.</li>}</ul></div></Modal>
}
