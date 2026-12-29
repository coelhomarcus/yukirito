import {Copy, EthernetPort, Plus, X} from 'lucide-react'
import type {Details, Server} from '../api/types'
import {isRunning, useAddress} from '../state'
import {Block, Button, Choices, copy, Failed, Field, Input, Loading, Pending, tell} from '../ui'
import {AT_END} from '../ui/looks'
import {change, said, useDetails, useDraft} from './changes'

/** Where it listens, and who reaches it. */
export function AddressPage({server}: {server: Server}) {
  const {data, error} = useDetails(server.id), address = useAddress()(server)
  return !data ? error ? <Failed>{error.message}</Failed> : <Loading/> : <>
      <Block title="Endereço" aside={<Button className="-mr-3.5" small look="quiet" icon={Copy} title="Copiar o endereço" onClick={() => copy(address, 'Endereço copiado.')}/>}><p className="mb-2.5 flex items-center gap-3 text-xl font-medium tracking-[-.02em] wrap-anywhere"><EthernetPort className="flex-none text-faint" size={22} aria-hidden/>{address}</p>
        <p className="max-w-[75ch] text-soft">{server.internal ? 'Só outros servidores desta máquina chegam nele. Num proxy, é este o endereço que se põe.' : 'É o que os jogadores digitam no Minecraft.'}</p>{!server.internal && /^\d+(\.\d+){3}:/.test(address) && <p className="mt-2 max-w-[75ch] text-soft">Para usar um nome no lugar do IP, crie no seu DNS um registro A que aponte para ele. Na Cloudflare, deixe a nuvem cinza: com a laranja o jogo não passa.</p>}</Block>
      <Port server={server} details={data}/><Extras server={server} details={data}/></>
}

/** More ports, for what its plugins or mods open. A new one without a number gets the next that is free. */
function Extras({server, details}: {server: Server, details: Details}) {
  const {value: {extra}, touched, busy, set, drop, save} = useDraft({extra: details.extra.map(one => ({port: String(one.port), use: one.use}))})
  const edit = (i: number, part: Partial<typeof extra[number]>) => set({extra: extra.map((one, at) => at === i ? {...one, ...part} : one)})
  function send() {
    if (extra.some(one => !/^\d{0,5}$/.test(one.port.trim()))) return tell('A porta é um número.')
    void save(() => change(server.id, {extra: extra.map(one => ({port: Number(one.port), use: one.use}))}, 'Salvo.'))
  }
  return <Block title="Portas extras" aside={<Button small icon={Plus} disabled={extra.length >= 10} onClick={() => set({extra: [...extra, {port: '', use: ''}]})}>Nova</Button>}>
    <p className="max-w-[75ch] text-soft">Para o que os plugins e mods abrem além do jogo, como chat de voz, jogadores de Bedrock ou um mapa no navegador. São abertas em TCP e UDP. Escreva o mesmo número na configuração do plugin ou do mod.</p>
    {extra.length > 0 && <ul className="mt-4 grid grid-cols-1 gap-2.5">{extra.map((one, i) => <li key={i} className="grid grid-cols-[minmax(0,1fr)_120px_40px] items-center gap-2">
      <Input aria-label="Para que serve" placeholder="Para que serve, como Chat de voz" autoComplete="off" maxLength={40} value={one.use} onChange={event => edit(i, {use: event.target.value})}/>
      <Input aria-label="Número da porta" placeholder="A próxima" inputMode="numeric" autoComplete="off" value={one.port} onChange={event => edit(i, {port: event.target.value})}/>
      <Button className={AT_END} look="quiet" icon={X} title="Tirar" onClick={() => set({extra: extra.filter((_, at) => at !== i)})}/></li>)}</ul>}
    {extra.length > 0 && <p className="mt-3 text-md text-faint">De {details.ports}, que são as abertas para fora.</p>}
    {touched.length > 0 && <Pending busy={busy} drop={drop} save={send}/>}</Block>
}

function Port({server, details}: {server: Server, details: Details}) {
  const {value: {port, internal}, touched, busy, set, drop, save} = useDraft({port: String(details.port), internal: details.internal})
  return <Block title="Porta"><div className="grid grid-cols-1 gap-5"><Field label="Número da porta" hint={internal ? 'De 1024 a 65535.' : `De ${details.ports}, que são as abertas para fora.`}><Input shape="h-11 w-full max-w-75 rounded-field px-4" inputMode="numeric" autoComplete="off" value={port} onChange={event => set({port: event.target.value})}/></Field>
    <Field group label="Quem conecta nele"><Choices label="Quem conecta nele" options={[[false, 'Jogadores'], [true, 'Só o proxy']]} value={internal} change={internal => set({internal})}/></Field></div>
    {touched.length > 0 && <Pending busy={busy} drop={drop} save={() => /^\d{1,5}$/.test(port.trim()) ? save(() => change(server.id, {port: Number(port), internal}, said(isRunning(server)))) : tell('A porta é um número.')}/>}</Block>
}
