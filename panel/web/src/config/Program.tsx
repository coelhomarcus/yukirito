import {Copy, Plus, RefreshCw, X} from 'lucide-react'
import {useNavigate} from 'react-router'
import {serverPath} from '../address'
import {api} from '../api/client'
import type {Details, Server} from '../api/types'
import {useBusy} from '../servers/actions'
import {isRunning} from '../state'
import {ask, Block, Button, Choices, copy, Failed, Field, Input, Loading, Pending, Select, tell} from '../ui'
import {ADVANCED, Opens} from '../ui/Advanced'
import {AREA, AT_END, cx} from '../ui/looks'
import {change, said, useDetails, useDraft} from './changes'
import {Version} from './Version'

/** What runs, with which Java, and the command that starts it. */
export function ProgramPage({server}: {server: Server}) {
  const {data, error} = useDetails(server.id)
  return data ? <Form server={server} details={data}/> : error ? <Failed>{error.message}</Failed> : <Loading/>
}

const MONO = 'font-mono md:text-[13.5px]'
function Form({server, details}: {server: Server, details: Details}) {
  const {command, build, needs, javas} = details
  const {value, touched, busy, set, drop, save} = useDraft({java: String(details.java), flags: details.flags, again: details.again, environment: Object.entries(details.environment)})
  const {java, flags, again, environment} = value
  function send() {
    const kept = environment.filter(([name, text]) => name.trim() || text), all = {java: Number(java), flags, again, environment: Object.fromEntries(kept.map(([name, text]) => [name.trim(), text]))}
    if (Object.keys(all.environment).length < kept.length) return tell('Duas variáveis têm o mesmo nome.')
    void save(() => change(server.id, Object.fromEntries(touched.map(key => [key, all[key]])), said(isRunning(server))))
  }
  const edit = (i: number, pair: [string, string]) => set({environment: environment.map((one, at) => at === i ? pair : one)})
  return <><Block title="Programa"><div className="grid grid-cols-1 gap-5"><Version server={server}><p>{[build && `Compilação ${build}`, needs > 0 && `pede o Java ${needs}`].filter(Boolean).join(', ') || 'O server.jar que você enviou'}</p></Version>
      <Field label="Versão do Java" hint="Um Java errado para a versão do Minecraft não liga."><Select options={[['0', needs ? `O que a versão pede, ${needs}` : 'O que a versão pede'], ...javas.map(one => [String(one), 'Java ' + one] as const)]} className="h-11 w-full max-w-90" value={java} change={java => set({java})}/></Field></div></Block>
    <Reinstall server={server}/>
    <details className={cx(ADVANCED, 'mt-1')} open={details.flags !== '' || details.again || Object.keys(details.environment).length > 0 || undefined}><summary><Opens/>Avançado</summary>
      <Block className="mb-gap" title="Comando que liga o servidor" aside={<Button className="-mr-3.5" small look="quiet" icon={Copy} title="Copiar o comando" onClick={() => copy(command, 'Comando copiado.')}/>}><code className="block rounded-field bg-back px-4 py-3.5 text-sm leading-[1.6] wrap-anywhere text-soft">{command}</code></Block>
      <Block className="mb-gap" title="Opções do Java"><Field label="Opções" hint="Separadas por espaço, como -XX:+UseG1GC. A RAM se escolhe em Memória RAM."><textarea className={cx(AREA, MONO)} rows={4} spellCheck={false} autoCapitalize="none" maxLength={2000} value={flags} onChange={event => set({flags: event.target.value})}/></Field></Block>
      <Block className="mb-gap" title="Quando ele desliga sozinho"><Choices label="Quando ele desliga sozinho" options={[[false, 'Fica desligado'], [true, 'Liga de novo']]} value={again} change={again => set({again})}/>
        <p className="mt-3 max-w-[75ch] text-soft">Ligar de novo serve para minigames, que se desligam no fim de cada partida. Desligado aqui no painel, ele continua desligado.</p></Block>
      <Block title="Variáveis de ambiente" aside={<Button small icon={Plus} onClick={() => set({environment: [...environment, ['', '']]})}>Nova</Button>}>{!environment.length ? <p className="text-soft">Nenhuma. Servem para plugins que leem uma senha ou um endereço de fora dos arquivos.</p>
        : <ul className="grid grid-cols-1 gap-2.5">{environment.map(([name, text], i) => <li key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_40px] items-center gap-2"><Input className={MONO} aria-label="Nome" placeholder="NOME" autoComplete="off" autoCapitalize="none" spellCheck={false} value={name} onChange={event => edit(i, [event.target.value, text])}/><Input className={MONO} aria-label={'Valor de ' + name} placeholder="valor" autoComplete="off" autoCapitalize="none" spellCheck={false} value={text} onChange={event => edit(i, [name, event.target.value])}/><Button className={AT_END} look="quiet" icon={X} title="Tirar" onClick={() => set({environment: environment.filter((_, at) => at !== i)})}/></li>)}</ul>}</Block></details>
    {touched.length > 0 && <Pending busy={busy} drop={drop} save={send}/>}</>
}

function Reinstall({server}: {server: Server}) {
  const navigate = useNavigate(), [busy, work] = useBusy(), {id, name, install, software, version, pack, pinned} = server, on = isRunning(server), own = software === 'custom'
  async function start() {
    if (await ask(`Reinstalar ${name}?`, 'O programa é baixado de novo, na mesma versão. O mundo, os plugins e as configurações ficam.', 'Reinstalar', false) && await work(() => api('reinstall', {server: id}))) navigate(serverPath(id))
  }
  return <Block title="Reinstalar"><p className="max-w-[75ch] text-soft">{own ? 'Um jar próprio não se reinstala: envie outro server.jar em Arquivos.' : `Baixa de novo o programa da versão ${version}, ${pack ? 'com a compilação que o modpack pede' : pinned ? `com a mesma compilação que ele já usava, a ${pinned}` : 'com a compilação mais nova'}. O mundo, os plugins e as configurações ficam.${on ? ' Desligue o servidor primeiro.' : ''}`}</p>
    {!own && <Button className="mt-3.5" icon={RefreshCw} disabled={busy || on || install === 'INSTALLING' || !!server.busy} onClick={start}>Reinstalar</Button>}</Block>
}
