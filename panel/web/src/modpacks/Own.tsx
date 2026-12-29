import {CircleAlert, Package, RefreshCw} from 'lucide-react'
import {useEffect, useState} from 'react'
import {Link} from 'react-router'
import {RELEASES} from '../addons/parts'
import {Changes, Unfold} from '../addons/Update'
import {api} from '../api/client'
import type {PackRelease, Server} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {useBusy} from '../servers/actions'
import {installing, isRunning} from '../state'
import {Block, Button, Field, Glyph, Modal, Note, Select} from '../ui'
import {Meter} from '../ui/Gauge'
import {moment} from '../words'
import {packPath} from './Packs'

/** The modpack of a server, and the way to a newer version of it. */
export function OwnPack({server}: {server: Server}) {
  const {id, busy, version} = server, pack = server.pack!, {data} = useWatch('upgrades', {server: id}, 600_000), [open, setOpen] = useState(false), step = installing(server), next = data?.releases.find(one => one.id === data.choice), held = !!busy
  useEffect(() => { if (!held) void Promise.all([refresh('addons'), refresh('upgrades')]) }, [held, pack.version])
  return <><Block title="Modpack">
      <div className="flex items-center gap-3.5 max-md:flex-wrap"><Glyph icon={Package}/><div className="min-w-0 flex-1 wrap-anywhere"><Link className="font-medium underline-offset-3 hover:underline" to={packPath(pack.slug)}>{pack.title}</Link>
          <small className="block text-md text-faint" role="status">Versão {pack.version}{step ? `. ${busy}, ${step.value} ${step.of || ''}` : busy ? `. ${busy}` : data && (next ? `. Já saiu a ${next.version}` : ', a mais nova para este servidor')}</small></div>
        {next && !held && <Button icon={RefreshCw} className="max-md:w-full" onClick={() => setOpen(true)}>Atualizar o modpack</Button>}</div>
      {step && <Meter className="mt-4 h-1.5" part={step.part} whole={step.whole} label="Quanto já baixou"/>}
      {data?.error && !held && <Note className="mt-4" tone="bad" icon={CircleAlert} role="status">{data.error}</Note>}</Block>
    {open && next && <Upgrade server={server} version={version} releases={data!.releases} first={next} close={() => setOpen(false)}/>}</>
}

/** What changes and what stays, before it begins. @param version of Minecraft that the server has */
function Upgrade({server, version, releases, first, close}: {server: Server, version: string, releases: PackRelease[], first: PackRelease, close: () => void}) {
  const {id, name} = server, pack = server.pack!, [picked, pick] = useState(first.id), [busy, work] = useBusy(), release = releases.find(one => one.id === picked) || first, on = isRunning(server)
  async function send() {
    if (!await work(() => api('upgrade', {server: id, release: release.id}))) return
    await refresh('state')
    close()
  }
  return <Modal size="slim" title="Atualizar o modpack" about={`${pack.title}, em ${name}`} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button look="main" disabled={busy || on} onClick={send}>Atualizar para a {release.version}</Button></>}>
    <div className="grid grid-cols-1 gap-5">
      {on && <Note className="" tone="warn">Desligue o servidor primeiro.</Note>}
      <div><Field label="Versão do modpack" hint={`De ${moment(release.at)}.${release.type === 'release' ? '' : ' Ainda está em teste e pode ter erros.'}`}><Select options={releases.map(one => [one.id, `${one.version}, Minecraft ${one.minecraft}${RELEASES[one.type] && `, ${RELEASES[one.type].toLowerCase()}`}`] as const)} value={release.id} change={pick}/></Field>
        <Unfold key={release.id} name={`O que mudou desde a ${pack.version}`} className="mt-1 text-md"><Changes server={id} release={release.id}/></Unfold></div>
      {release.minecraft !== version && <Note className="" tone="warn" icon={CircleAlert}>O Minecraft passa da {version} para a {release.minecraft}. O mundo é convertido ao ligar, e só volta para a {version} pelo backup.</Note>}
      <ul className="grid gap-2 text-soft"><li>Antes de tudo, é feito um backup. Se algo falhar, o servidor volta sozinho a ele.</li><li>O mundo, os mods que você pôs e as configurações que mudaram aqui ficam.</li>{pack.needed && <li>Depois, quem joga instala a mesma versão no próprio Minecraft.</li>}</ul></div></Modal>
}
