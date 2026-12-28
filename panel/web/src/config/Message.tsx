import type {GameOptions, Server} from '../api/types'
import {Listing} from '../listing/Listing'
import {Failed, Loading, Pending} from '../ui'
import {useGameDraft, useOptions} from './options'

/** How it appears in the server list of the game. */
export function MessagePage({server}: {server: Server}) {
  const {data, error} = useOptions(server.id)
  return data ? <Form server={server} values={data.values}/> : error ? <Failed>{error.message}</Failed> : <Loading/>
}

function Form({server, values}: {server: Server, values: GameOptions}) {
  const {value, touched, busy, set, drop, save} = useGameDraft(server, values)
  return <><Listing server={server} motd={value.motd || ''} most={value['max-players'] || '0'} change={motd => set({motd})}/>{touched.length > 0 && <Pending busy={busy} drop={drop} save={() => void save()}/>}</>
}
