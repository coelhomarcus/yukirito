import {useState, type FormEvent} from 'react'
import {useNavigate} from 'react-router'
import {serverPath} from '../address'
import {api} from '../api/client'
import type {Server} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {isRunning, useServers} from '../state'
import {Button, Field, Hint, Input, Modal, Select} from '../ui'
import {moment, size} from '../words'

const NOW = 'now'
/** A name that no server has yet, with room for its number. */
function free(name: string, servers: Server[]) {
  const names = Array.from({length: servers.length + 1}, (_, i) => name.slice(0, 28).trim() + (i ? ` (cópia ${i + 1})` : ' (cópia)'))
  return names.find(one => !servers.some(server => server.name.toLowerCase() === one.toLowerCase()))!
}

/** Another server like this one, or like one of its backups. @param backup the one already chosen */
export function Duplicate({server, backup, close}: {server: Server, backup?: string, close: () => void}) {
  const {id, name: own, disk} = server, {state} = useServers(), {data} = useWatch('backups', {server: id}, 30_000), navigate = useNavigate()
  const [name, setName] = useState(() => free(own, state?.servers || [])), [from, setFrom] = useState(backup || NOW), [busy, setBusy] = useState(false), [failed, setFailed] = useState('')
  const backups = data?.backups.filter(one => !one.world) || [], left = state?.machine.diskFree, tight = from === NOW && disk !== undefined && left !== undefined && left < disk + 1024
  async function send(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setFailed('')
    try {
      const made = await api('duplicate', {server: id, name: name.trim(), ...from !== NOW && {backup: from}})
      await refresh('state', 'backups')
      close()
      return navigate(serverPath(made.id))
    } catch (e) {
      setFailed((e as Error).message)
    }
    setBusy(false)
  }
  return <Modal size="slim" title={backup ? 'Criar servidor com o backup' : `Duplicar ${own}`} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button type="submit" form="duplicating" look="main" disabled={busy || !name.trim()}>{busy ? 'Criando' : 'Criar servidor'}</Button></>}>
    <form id="duplicating" className="grid grid-cols-1 gap-5" onSubmit={send}>
      <Field label="Nome do servidor novo"><Input required autoFocus maxLength={40} autoComplete="off" value={name} onChange={event => setName(event.target.value)}/></Field>
      <Field label="Arquivos de quando" hint={from === NOW && isRunning(server) && 'Não derruba ninguém.'}><Select options={[[NOW, 'Como está agora'], ...backups.map(one => [one.name, 'Backup de ' + moment(one.at) + (one.title && ', ' + one.title)] as const)]} value={from} change={setFrom}/></Field>
      <p>Ele nasce <b className="font-medium text-ink">desligado</b>, com outra porta e a mesma RAM. A agenda não vai junto{server.origin && ', e ele não recebe as versões do GitHub'}.</p>
      {tight && <Hint bad>Precisa de {size(disk)} de espaço em disco, e a máquina tem {size(left)} livres.</Hint>}{failed && <Hint bad>{failed}</Hint>}</form></Modal>
}
