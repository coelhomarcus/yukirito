import {CircleAlert} from 'lucide-react'
import {useEffect, useRef, useState} from 'react'
import {api} from '../api/client'
import type {Changed, Edition, Followed} from '../api/types'
import {refresh} from '../api/watch'
import {Mark} from '../marks/Mark'
import {useBusy} from '../servers/actions'
import {isRunning, useServers} from '../state'
import {Button, Choices, Field, Input, Loading, Modal, Note, Tag} from '../ui'
import {ADVANCED, Opens} from '../ui/Advanced'
import {DIVIDED} from '../ui/looks'
import {plural} from '../words'

/** Everything is downloaded and compared first. Only then somebody says that it may change. */
export function Update({project, next, close}: {project: Followed, next: Edition, close: () => void}) {
  const {id, name, plan, doing, error} = project, {state} = useServers(), [theirs, setTheirs] = useState<Record<string, string[]>>({}), [answers, setAnswers] = useState<Record<string, string>>({}), [busy, work] = useBusy(), [seen, setSeen] = useState(false), begun = useRef(false)
  const prepare = (variables: Record<string, string>) => work(async () => { await api('planproject', {project: id, version: next.id, variables}); await refresh('projects'); setSeen(true) })
  useEffect(() => { //always again: what is here may have changed since somebody last looked
    if (begun.current) return
    begun.current = true
    void prepare({}).then(good => { if (!good) close() })
  }, [])
  const ready = seen && !doing ? plan : undefined, questions = Object.entries(ready?.asked || {}), changes = ready?.changes || [], touched = changes.filter(changesIt), still = changes.filter(one => !changesIt(one)), of = (id: string) => state?.servers.find(one => one.id === id)
  const flip = (server: string, path: string, repository: boolean) => setTheirs({...theirs, [server]: [...(theirs[server] || []).filter(one => one !== path), ...repository ? [path] : []]})
  const leave = () => { void api('dismissproject', {project: id}).then(() => refresh('projects'), () => {}); close() }
  async function send() {
    if (await work(async () => { await api('updateproject', {project: id, version: next.id, chosen: theirs}); await refresh('projects', 'state') })) close()
  }
  return <Modal size="large" title={`Atualizar para a ${next.label}`} about={name} close={leave} foot={<><Button onClick={leave}>Cancelar</Button>{questions.length ? <Button look="main" disabled={busy || questions.some(([key]) => !answers[key]?.trim())} onClick={() => prepare(answers)}>Continuar</Button> : <Button look="main" disabled={busy || !ready} onClick={send}>{!ready ? 'Atualizar' : touched.length ? 'Atualizar ' + plural(touched.length, 'servidor', 'servidores') : 'Marcar como atualizado'}</Button>}</>}>
    {seen && error && !doing ? <Note className="" tone="bad" icon={CircleAlert}>{error}</Note> : !ready ? <div role="status" className="text-center"><Loading/><p className="-mt-4">Baixando e comparando com o que está aqui. Nada muda ainda.</p></div>
      : questions.length ? <div className="grid gap-5"><p>Esta versão pede algo que ainda não foi preenchido.</p>{questions.map(([key, question]) => <Field key={key} label={question}><Input autoComplete="off" spellCheck={false} value={answers[key] || ''} onChange={event => setAnswers({...answers, [key]: event.target.value})}/></Field>)}</div>
      : <><ul>{touched.map(one => { const server = of(one.server); return server && <li key={one.server} className={DIVIDED + ' py-4 first:pt-1'}><div className="flex items-start gap-3.5"><Mark software={server.software} size={36}/><div className="min-w-0 flex-1"><h3 className="leading-tight wrap-anywhere text-ink">{server.name}</h3><p className="mt-0.5 text-md">{said(one, server.program, server.version)}</p></div>{isRunning(server) ? <Tag tone="busy">Desliga e liga de novo</Tag> : <Tag>Está desligado</Tag>}</div>
            {one.both.length > 0 && <div className="mt-3.5 rounded-[20px] bg-raised px-4.5 py-3.5"><p className="text-ink">{one.both.length === 1 ? 'Um arquivo foi mudado aqui e no repositório. Qual vale?' : `${one.both.length} arquivos foram mudados aqui e no repositório. Quais valem?`}</p><ul className="mt-1">{one.both.map(path => <li key={path} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-3"><code className="min-w-0 font-mono text-sm wrap-anywhere text-ink">{path}</code><div className="*:bg-float"><Choices label={'Qual vale de ' + path} options={[[false, 'O daqui'], [true, 'O do repositório']]} value={!!theirs[one.server]?.includes(path)} change={repository => flip(one.server, path, repository)}/></div></li>)}</ul></div>}
            {one.put.length + one.gone.length > 0 && <details className={ADVANCED + ' mt-2 text-md'}><summary><Opens/>Ver os arquivos</summary><ul className="grid gap-1 font-mono text-sm">{one.put.map(path => <li key={path} className="wrap-anywhere">{path}</li>)}{one.gone.map(path => <li key={path} className="wrap-anywhere text-red">{path}, sai</li>)}</ul></details>}</li> })}</ul>
          {still.length > 0 && <p className="border-t border-line pt-4">{list(still.map(one => of(one.server)?.name || ''))} {still.length === 1 ? 'não muda e continua ligado.' : 'não mudam e continuam ligados.'}</p>}
          {ready.left.length > 0 && <Note className="mt-4" tone="warn" icon={CircleAlert}>{list(ready.left.map(one => of(one)?.name || ''))} {ready.left.length === 1 ? 'saiu do repositório: fica aqui como está, sem receber versões.' : 'saíram do repositório: ficam aqui como estão, sem receber versões.'}</Note>}
          {touched.some(one => one.program) && <Note className="mt-4" tone="warn" icon={CircleAlert}>O Minecraft muda de versão. O mundo é convertido ao ligar, e só volta atrás pelo backup.</Note>}
          {touched.length > 0 && <p className="mt-4 text-md text-faint">É um servidor por vez, com um backup antes de cada um. Os mundos e o que você pôs aqui ficam. Se algo falhar, aquele servidor volta sozinho ao backup e os seguintes não são tocados.</p>}</>}</Modal>
}

const changesIt = (one: Changed) => one.put.length + one.both.length + one.gone.length > 0 || !!one.program || !!one.start
const list = (names: string[]) => new Intl.ListFormat('pt-BR').format(names)
/** What changes in it, in words. */
function said({put, gone, both, program, start}: Changed, name: string, now: string) {
  const parts = [program && `${name} ${now} passa para o ${program}`, put.length && plural(put.length, 'arquivo muda', 'arquivos mudam'), gone.length && plural(gone.length, 'arquivo sai', 'arquivos saem'), start && 'as variáveis ou as opções de ligar mudam'].filter(Boolean) as string[]
  const text = list(parts.length ? parts : [plural(both.length, 'arquivo em dúvida', 'arquivos em dúvida')])
  return text[0]!.toUpperCase() + text.slice(1) + '.'
}
