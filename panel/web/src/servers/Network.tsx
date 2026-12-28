import {Copy, EthernetPort} from 'lucide-react'
import type {Details, Server} from '../api/types'
import {isRunning, useAddress} from '../state'
import {Block, Button, Choices, copy, Failed, Field, Heading, Input, Loading, Pending, tell} from '../ui'
import {change, said, useDetails, useDraft} from './changes'

/** Where it listens, and who reaches it. */
export function NetworkPage({server}: {server: Server}) {
  const {data, error} = useDetails(server.id), address = useAddress()(server)
  return <><Heading title="Rede"/>
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : <div className="halves">
      <Block title="Endereço" aside={<Button small look="quiet" icon={Copy} title="Copiar o endereço" onClick={() => copy(address, 'Endereço copiado.')}/>}><p className="address-big"><EthernetPort size={22} aria-hidden/>{address}</p>
        <p className="soft">{server.internal ? 'Só outros servidores desta máquina chegam nele. Num proxy, é este o endereço que se põe.' : 'É o que os jogadores digitam no Minecraft.'}</p>{!server.internal && /^\d+(\.\d+){3}:/.test(address) && <p className="soft">Para usar um nome no lugar do IP, crie no seu DNS um registro A que aponte para ele. Na Cloudflare, deixe a nuvem cinza: com a laranja o jogo não passa.</p>}</Block>
      <Port server={server} details={data}/></div>}</>
}

function Port({server, details}: {server: Server, details: Details}) {
  const {value: {port, internal}, touched, busy, set, drop, save} = useDraft({port: String(details.port), internal: details.internal})
  return <Block title="Porta"><div className="stack"><Field label="Número da porta" hint={internal ? 'De 1024 a 65535.' : `De ${details.ports}, que são as abertas para fora.`}><Input inputMode="numeric" autoComplete="off" value={port} onChange={event => set({port: event.target.value})}/></Field>
    <div className="field"><span>Quem conecta nele</span><Choices label="Quem conecta nele" options={[[false, 'Jogadores'], [true, 'Só o proxy']]} value={internal} change={internal => set({internal})}/></div></div>
    {touched.length > 0 && <Pending busy={busy} drop={drop} save={() => /^\d{1,5}$/.test(port.trim()) ? save(() => change(server.id, {port: Number(port), internal}, said(isRunning(server)))) : tell('A porta é um número.')}/>}</Block>
}
