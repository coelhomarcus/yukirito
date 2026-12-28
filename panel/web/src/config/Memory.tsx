import type {Details, Server} from '../api/types'
import {fits, reserved, toGigabytes, toMegabytes} from '../home/memory'
import {Share} from '../home/Share'
import {isRunning, useServers} from '../state'
import {Block, Failed, Field, Input, Loading, Pending, tell} from '../ui'
import {size} from '../words'
import {change, said, useDetails, useDraft} from './changes'

/** How much RAM it can use. */
export function MemoryPage({server}: {server: Server}) {
  const {data, error} = useDetails(server.id)
  return data ? <Form server={server} details={data}/> : error ? <Failed>{error.message}</Failed> : <Loading/>
}

function Form({server, details: {memory: now, java, needs, room, least}}: {server: Server, details: Details}) {
  const {value: {memory}, touched, busy, set, drop, save} = useDraft({memory: toGigabytes(now)}), {state} = useServers(), megabytes = toMegabytes(memory), version = java || needs, most = room === undefined ? undefined : fits(room, version)
  return <><Block title="Memória RAM"><div className="grid grid-cols-1 gap-5"><Field className="max-w-90" label="Quanta RAM ele pode usar, em GB" hint={`O mínimo é ${size(least)}.${most === undefined ? '' : ` Agora dá para escolher até ${toGigabytes(most)} GB.`}`}><Input inputMode="decimal" autoComplete="off" value={memory} onChange={event => set({memory: event.target.value})}/></Field>
    {megabytes ? <Share takes={reserved(megabytes, version)} room={room} whole={state?.machine.memory}/> : undefined}</div></Block>
    {touched.length > 0 && <Pending busy={busy} drop={drop} save={() => megabytes ? save(() => change(server.id, {memory: megabytes}, said(isRunning(server)))) : tell('A memória RAM é um número, como 2 ou 2,5.')}/>}</>
}
