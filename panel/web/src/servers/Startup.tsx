import {Copy, Plus, X} from 'lucide-react'
import type {Details, Server} from '../api/types'
import {fits, reserved, toGigabytes, toMegabytes} from '../home/memory'
import {isRunning, kindOf} from '../state'
import {Block, Button, copy, Failed, Field, Heading, Input, Loading, Pending, Select, tell} from '../ui'
import {size} from '../words'
import {change, said, useDetails, useDraft} from './changes'

/** Como o servidor liga: o comando, e o que se muda nele. */
export function StartupPage({server}: {server: Server}) {
  const {data, error} = useDetails(server.id)
  return <><Heading title="Inicialização"/>
    {server.outdated && <p className="note warn">Algo mudou e só vale depois de reiniciar.</p>}
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : <Form server={server} details={data}/>}</>
}

function Form({server, details}: {server: Server, details: Details}) {
  const {command, build, room, needs, javas, least} = details
  const {value, touched, busy, set, drop, save} = useDraft({memory: toGigabytes(details.memory), java: String(details.java), flags: details.flags, environment: Object.entries(details.environment)})
  const {memory, java, flags, environment} = value, megabytes = toMegabytes(memory), version = Number(java) || needs, most = room === undefined ? undefined : fits(room, version)
  function send() {
    if (!megabytes) return tell('A memória é um número, como 2 ou 2,5.')
    const kept = environment.filter(([name, text]) => name.trim() || text), all = {memory: megabytes, java: Number(java), flags, environment: Object.fromEntries(kept.map(([name, text]) => [name.trim(), text]))}
    if (Object.keys(all.environment).length < kept.length) return tell('Duas variáveis têm o mesmo nome.')
    void save(() => change(server.id, Object.fromEntries(touched.map(key => [key, all[key]])), said(isRunning(server))))
  }
  const edit = (i: number, pair: [string, string]) => set({environment: environment.map((one, at) => at === i ? pair : one)})
  return <><div className="halves wide-first">
    <Block title="Comando" aside={<Button small look="quiet" icon={Copy} title="Copiar o comando" onClick={() => copy(command, 'Comando copiado.')}/>}><code className="command">{command}</code></Block>
    <Block title="Programa"><p>{kindOf(server)}</p><p className="faint">{[build && `Compilação ${build}`, needs > 0 && `pede o Java ${needs}`].filter(Boolean).join(', ') || 'O server.jar que você enviou'}</p></Block></div>
    <div className="halves startup">
      <Block title="Memória"><Field label="Em GB" hint={`Com a folga do Java, reserva ${megabytes ? size(reserved(megabytes, version)) : '?'}.${most === undefined ? '' : ` Agora cabem até ${toGigabytes(most)} GB.`} O mínimo é ${size(least)}.`}><Input inputMode="decimal" autoComplete="off" value={memory} onChange={event => set({memory: event.target.value})}/></Field></Block>
      <Block title="Java"><Field label="Versão" hint="Um Java errado para a versão do Minecraft não liga."><Select options={[['0', needs ? `O que a versão pede, ${needs}` : 'O que a versão pede'], ...javas.map(one => [String(one), 'Java ' + one] as const)]} value={java} change={java => set({java})}/></Field></Block>
      <Block title="Opções do Java"><Field label="Opções" hint="Separadas por espaço, como -XX:+UseG1GC. A memória não entra aqui."><textarea className="area mono" rows={4} spellCheck={false} autoCapitalize="none" maxLength={2000} value={flags} onChange={event => set({flags: event.target.value})}/></Field></Block>
      <Block title="Variáveis de ambiente" aside={<Button small icon={Plus} onClick={() => set({environment: [...environment, ['', '']]})}>Nova</Button>}>{!environment.length ? <p className="soft">Nenhuma. Servem para plugins que leem uma senha ou um endereço de fora dos arquivos.</p>
        : <ul className="stack pairs">{environment.map(([name, text], i) => <li key={i}><Input className="mono" aria-label="Nome" placeholder="NOME" autoComplete="off" autoCapitalize="none" spellCheck={false} value={name} onChange={event => edit(i, [event.target.value, text])}/><Input className="mono" aria-label={'Valor de ' + name} placeholder="valor" autoComplete="off" autoCapitalize="none" spellCheck={false} value={text} onChange={event => edit(i, [name, event.target.value])}/><Button look="quiet" icon={X} title="Tirar" onClick={() => set({environment: environment.filter((_, at) => at !== i)})}/></li>)}</ul>}</Block>
    </div>
    {touched.length > 0 && <Pending busy={busy} drop={drop} save={send}/>}</>
}
