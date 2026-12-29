import {CircleAlert, Download, FolderOutput, Trash2} from 'lucide-react'
import {useState} from 'react'
import {api, exportLink} from '../api/client'
import type {Server} from '../api/types'
import {put, useWatch} from '../api/watch'
import {attempt, Block, Button, Modal, Note, Toggle} from '../ui'
import {Meter} from '../ui/Gauge'
import {buttonLook} from '../ui/looks'
import {bytes, moment, size} from '../words'

/** Takes the whole server to another place, in a .zip that is made once and waits to be downloaded. */
export function ExportBlock({server}: {server: Server}) {
  const key = {server: server.id}, {data} = useWatch('exported', key, now => now?.making === undefined ? 15_000 : 1500), [asking, ask] = useState(false), [busy, setBusy] = useState(false), {disk} = server
  async function work(action: () => Promise<unknown>) {
    setBusy(true)
    await attempt(action)
    setBusy(false)
  }
  const making = data?.making, ready = making === undefined && data?.size !== undefined
  return <Block title="Exportar"><p className="max-w-[75ch] text-soft">Junta o servidor inteiro em um .zip para levar a outro painel como este ou guardar fora daqui: o mundo, os plugins ou mods com os bancos de dados deles, as configurações, a agenda e as portas extras. Lá, use <b className="font-medium text-ink">Criar servidor</b>, <b className="font-medium text-ink">Importar .zip</b>.</p>
    {data?.error && <Note className="mt-3.5 bg-red/12!" tone="bad" icon={CircleAlert} role="alert">{data.error}</Note>}
    {making !== undefined ? <div className="mt-4 max-w-120" role="status"><p className="mb-2 flex justify-between gap-3 text-md text-soft">Exportando<span className="tabular-nums"><span className="text-ink">{size(making)}</span>{disk !== undefined && disk >= making && ` de ${size(disk)}`}</span></p><Meter part={making} whole={disk !== undefined && disk >= making ? disk : undefined} label="Quanto já foi lido"/><p className="mt-2 text-md text-faint">Pode sair desta página: isto continua sozinho.</p></div>
      : ready ? <><div className="mt-3.5 flex flex-wrap items-center gap-2"><a className={buttonLook({look: 'main'})} href={exportLink(server.id)} download><Download size={18} aria-hidden/>Baixar o .zip ({bytes(data.size!)})</a><Button icon={FolderOutput} disabled={busy || !!data.busy} onClick={() => ask(true)}>Exportar de novo</Button><Button look="quiet" icon={Trash2} title="Apagar este .zip" disabled={busy} onClick={() => work(async () => put(['exported', key], await api('dropexport', key)))}/></div><p className="mt-2 text-md text-faint">Feito em {moment(data.at!)}. Sai sozinho do disco em {moment(data.until!)}.</p></>
      : <Button className="mt-3.5" icon={FolderOutput} disabled={busy || server.install !== 'READY' || !!server.busy || server.state === 'LOST'} onClick={() => ask(true)}>Exportar o servidor</Button>}
    {asking && <Ask server={server} close={() => ask(false)} go={variables => { ask(false); void work(async () => put(['exported', key], await api('export', {...key, variables}))) }}/>}</Block>
}

function Ask({server: {name}, close, go}: {server: Server, close: () => void, go: (variables: boolean) => void}) {
  const [variables, setVariables] = useState(false)
  return <Modal size="slim" title={`Exportar ${name}`} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button look="main" onClick={() => go(variables)}>Exportar</Button></>}><div className="grid grid-cols-1 gap-4">
    <p>Não derruba ninguém. Os backups guardados aqui não vão junto.</p>
    <Toggle boxed name="Levar as variáveis de ambiente" on={variables} change={() => setVariables(!variables)}>Podem ter senhas e tokens.</Toggle>
    <Note className="" tone="warn" icon={CircleAlert}>As configurações dos plugins também podem ter senhas. Só mande este .zip a quem você confia.</Note>
    <p className="text-md text-faint">Um banco de dados que roda fora da pasta, como um MySQL, não vai: o painel não cuida dele.</p></div></Modal>
}
