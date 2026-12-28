import {Copy, Plus, X} from 'lucide-react'
import type {Details, Server} from '../api/types'
import {ADVANCED, Opens} from '../home/Create'
import {Share} from '../home/Share'
import {fits, reserved, toGigabytes, toMegabytes} from '../home/memory'
import {Mark} from '../marks/Mark'
import {isRunning, kindOf, useServers} from '../state'
import {Block, Button, copy, Failed, Field, Halves, Heading, Input, Loading, Note, Pending, Select, tell} from '../ui'
import {AREA, AT_END, cx} from '../ui/looks'
import {size} from '../words'
import {change, said, useDetails, useDraft} from './changes'

/** How the server starts: the command, and what can be changed in it. */
export function StartupPage({server}: {server: Server}) {
  const {data, error} = useDetails(server.id)
  return <><Heading title="Inicialização"/>
    {server.outdated && <Note tone="warn">Algo mudou e só vale depois de reiniciar.</Note>}
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : <Form server={server} details={data}/>}</>
}

const MONO = 'font-mono md:text-[13.5px]'
function Form({server, details}: {server: Server, details: Details}) {
  const {command, build, room, needs, javas, least} = details
  const {value, touched, busy, set, drop, save} = useDraft({memory: toGigabytes(details.memory), java: String(details.java), flags: details.flags, environment: Object.entries(details.environment)})
  const {state} = useServers(), {memory, java, flags, environment} = value, megabytes = toMegabytes(memory), version = Number(java) || needs, most = room === undefined ? undefined : fits(room, version)
  function send() {
    if (!megabytes) return tell('A memória RAM é um número, como 2 ou 2,5.')
    const kept = environment.filter(([name, text]) => name.trim() || text), all = {memory: megabytes, java: Number(java), flags, environment: Object.fromEntries(kept.map(([name, text]) => [name.trim(), text]))}
    if (Object.keys(all.environment).length < kept.length) return tell('Duas variáveis têm o mesmo nome.')
    void save(() => change(server.id, Object.fromEntries(touched.map(key => [key, all[key]])), said(isRunning(server))))
  }
  const edit = (i: number, pair: [string, string]) => set({environment: environment.map((one, at) => at === i ? pair : one)})
  return <><Halves>
    <Block title="Memória RAM"><div className="grid grid-cols-1 gap-5"><Field label="Quanta RAM ele pode usar, em GB" hint={`O mínimo é ${size(least)}.${most === undefined ? '' : ` Agora dá para escolher até ${toGigabytes(most)} GB.`}`}><Input inputMode="decimal" autoComplete="off" value={memory} onChange={event => set({memory: event.target.value})}/></Field>
      {megabytes ? <Share takes={reserved(megabytes, version)} room={room} whole={state?.machine.memory}/> : undefined}</div></Block>
    <Block title="Programa"><div className="grid grid-cols-1 gap-5"><div className="flex items-center gap-3.5"><Mark software={server.software} size={44}/><div className="min-w-0"><p>{kindOf(server)}</p><p className="text-faint">{[build && `Compilação ${build}`, needs > 0 && `pede o Java ${needs}`].filter(Boolean).join(', ') || 'O server.jar que você enviou'}</p></div></div>
      <Field label="Versão do Java" hint="Um Java errado para a versão do Minecraft não liga."><Select options={[['0', needs ? `O que a versão pede, ${needs}` : 'O que a versão pede'], ...javas.map(one => [String(one), 'Java ' + one] as const)]} value={java} change={java => set({java})}/></Field></div></Block></Halves>
    <details className={cx(ADVANCED, 'mt-5')} open={details.flags !== '' || Object.keys(details.environment).length > 0 || undefined}><summary><Opens/>Avançado</summary>
      <Block className="mb-gap" title="Comando que liga o servidor" aside={<Button className="-mr-3.5" small look="quiet" icon={Copy} title="Copiar o comando" onClick={() => copy(command, 'Comando copiado.')}/>}><code className="block rounded-field bg-back px-4 py-3.5 text-sm leading-[1.6] wrap-anywhere text-soft">{command}</code></Block>
      <Halves><Block title="Opções do Java"><Field label="Opções" hint="Separadas por espaço, como -XX:+UseG1GC. A RAM se escolhe no campo dela."><textarea className={cx(AREA, MONO)} rows={4} spellCheck={false} autoCapitalize="none" maxLength={2000} value={flags} onChange={event => set({flags: event.target.value})}/></Field></Block>
      <Block title="Variáveis de ambiente" aside={<Button small icon={Plus} onClick={() => set({environment: [...environment, ['', '']]})}>Nova</Button>}>{!environment.length ? <p className="text-soft">Nenhuma. Servem para plugins que leem uma senha ou um endereço de fora dos arquivos.</p>
        : <ul className="grid grid-cols-1 gap-2.5">{environment.map(([name, text], i) => <li key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_40px] items-center gap-2"><Input className={MONO} aria-label="Nome" placeholder="NOME" autoComplete="off" autoCapitalize="none" spellCheck={false} value={name} onChange={event => edit(i, [event.target.value, text])}/><Input className={MONO} aria-label={'Valor de ' + name} placeholder="valor" autoComplete="off" autoCapitalize="none" spellCheck={false} value={text} onChange={event => edit(i, [name, event.target.value])}/><Button className={AT_END} look="quiet" icon={X} title="Tirar" onClick={() => set({environment: environment.filter((_, at) => at !== i)})}/></li>)}</ul>}</Block></Halves></details>
    {touched.length > 0 && <Pending busy={busy} drop={drop} save={send}/>}</>
}
