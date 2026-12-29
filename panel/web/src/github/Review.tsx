import {CircleAlert, Info} from 'lucide-react'
import {useState, type FormEvent, type ReactNode} from 'react'
import {useNavigate, useParams, useSearchParams} from 'react-router'
import {FOLLOWED, GITHUB, HOME} from '../address'
import {api} from '../api/client'
import type {Calls, Edition, Offered, Question} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {DAILY, DAILY_IS, EULA} from '../home/Create'
import {reserved, toGigabytes, toMegabytes} from '../home/memory'
import {Mark} from '../marks/Mark'
import {useServers} from '../state'
import {Back, Block, Button, Cell, Choices, Field, Heading, Input, Loading, Note, Row, Select, Table, Tag, tell, Toggle} from '../ui'
import {Meter} from '../ui/Gauge'
import {cx, LINK} from '../ui/looks'
import {ago, plural, size} from '../words'

/** With `falta`, only the servers that a repository already followed has and nobody made here. */
export function Review() {
  const [address] = useSearchParams(), project = address.get('falta')
  return project ? <Missing key={project} project={project}/> : <Whole/>
}

const called = ({label, early, at}: Edition, first: boolean) => `${label}${early ? ', em teste' : ''}, ${ago(at)}${first ? ', a mais nova' : ''}`
const Source = ({name}: {name: string}) => <a className={LINK} href={'https://github.com/' + name} target="_blank" rel="noreferrer">{name}</a>

/** Most of the time it is something to be fixed there, so it isn't asked again by itself. */
const Refused = ({of, children}: {of: 'preview' | 'absentproject', children: string}) => <Note className="" tone="bad" icon={CircleAlert} role="alert" act={<Button small onClick={() => refresh(of)}>Tentar de novo</Button>}>{children}</Note>

/** What a repository would create here, to check and change before anything is downloaded. */
function Whole() {
  const {owner = '', name = ''} = useParams(), repository = owner + '/' + name, [branch, setBranch] = useState<string>(), [version, pick] = useState(''), {data: followed} = useWatch('projects', {}, 60_000), navigate = useNavigate()
  const {data, error, isPlaceholderData: old} = useWatch('preview', {repository, version, ...branch !== undefined && {branch}}, 600_000), mine = followed?.projects.find(one => one.repository.toLowerCase() === repository.toLowerCase())
  return <><Back to={GITHUB}>Criar do GitHub</Back>
    {!data ? error ? <Refused of="preview">{error.message}</Refused> : <Loading/> : <><Heading title={data.name || name} about={<Source name={data.repository}/>}/>
      {mine && <Note className="mb-gap" icon={Info} act={<Button small onClick={() => navigate(FOLLOWED)}>Ver os que já existem</Button>}>Este repositório já tem servidores aqui. Daqui saem outros, separados deles.</Note>}
      <Block className="mb-gap" title="Versão"><div className="grid grid-cols-2 items-start gap-5 max-md:grid-cols-1">
        <Field group label="Quais versões seguir" hint={(branch ?? data.branch) ? 'Cada commit da branch é uma versão nova.' : 'As que são publicadas em Releases, no GitHub.'}><Choices label="Quais versões seguir" options={[['', 'As publicadas'], [data.main, 'A branch ' + data.main]]} value={branch ?? data.branch} change={next => { setBranch(next); pick('') }}/></Field>
        {data.version && !error && <Field label="Começar pela" hint="Depois você atualiza quando quiser."><Select options={data.versions.map((one, i) => [one.id, called(one, !i)] as const)} value={version || data.version} change={pick}/></Field>}</div></Block>
      {error ? <Refused of="preview">{error.message}</Refused> : old ? <Loading/> : data.problem ? <Refused of="preview">{data.problem}</Refused>
        : <Form key={data.version} servers={data.servers!} asked={data.asked!} send={chosen => api('createproject', {repository, branch: data.branch, version: data.version!, ...chosen})}/>}</>}</>
}

function Missing({project}: {project: string}) {
  const {data: followed} = useWatch('projects', {}, 60_000), {data, error} = useWatch('absentproject', {project}, 600_000), mine = followed?.projects.find(one => one.id === project)
  return <><Back to={FOLLOWED}>GitHub</Back>{!data || !mine ? error ? <Refused of="absentproject">{error.message}</Refused> : <Loading/> : <><Heading title={'Criar os que faltam de ' + mine.name} about={<><Source name={mine.repository}/>, na versão {data.version}</>}/>
    {data.servers.length ? <Form servers={data.servers} asked={data.asked} send={chosen => api('moreproject', {project, ...chosen})}/> : <p className="text-soft">Todos já foram criados.</p>}</>}</>
}

type Chosen = Omit<Calls['moreproject'][0], 'project'>
interface Kept { on: boolean, name: string, memory: string, port: string }
function Form({servers, asked, send: create}: {servers: Offered[], asked: Question[], send: (chosen: Chosen) => Promise<unknown>}) {
  const navigate = useNavigate(), {state} = useServers(), room = state?.machine.room, {data: catalog} = useWatch('software', {}, 300_000)
  const [rows, setRows] = useState<Record<string, Kept>>(() => Object.fromEntries(servers.map(one => [one.key, {on: true, name: one.name, memory: toGigabytes(one.memory), port: String(one.port)}])))
  const [answers, setAnswers] = useState<Record<string, string>>({}), [eula, setEula] = useState(false), [start, setStart] = useState(true), [backup, setBackup] = useState(true), [busy, setBusy] = useState(false), [failed, setFailed] = useState('')
  const edit = (key: string, change: Partial<Kept>) => setRows({...rows, [key]: {...rows[key]!, ...change}}), chosen = servers.filter(one => rows[one.key]!.on), needs = chosen.some(one => !one.proxy)
  const total = chosen.reduce((sum, one) => sum + reserved(toMegabytes(rows[one.key]!.memory) || 0), 0), tight = room !== undefined && total > room
  async function send(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setFailed('')
    try {
      await create({variables: answers, eula: needs && eula, start, backup, servers: Object.fromEntries(chosen.map(one => { const {name, memory, port} = rows[one.key]!; return [one.key, {name: name.trim(), memory: toMegabytes(memory) || 0, port: Number(port)}] }))})
      await refresh('state', 'projects', 'preview', 'absentproject')
      tell(plural(chosen.length, 'servidor criado.', 'servidores criados.'), true)
      return navigate(HOME)
    } catch (e) {
      setFailed((e as Error).message)
    }
    setBusy(false)
  }
  return <form className="grid grid-cols-1 gap-gap" onSubmit={send}>
    <Block title="Servidores" note={servers.length > 1 ? `${chosen.length} de ${servers.length} escolhidos` : undefined} flush><Table tall="[--row:64px]" names={['Servidor', 'Nome', 'Memória RAM', 'Porta', 'Quem conecta nele']}>{servers.map(one => <One key={one.key} one={one} row={rows[one.key]!} edit={change => edit(one.key, change)}/>)}</Table>
      <div className="border-t border-line pt-4"><p className="flex flex-wrap justify-between gap-x-3">Memória RAM de todos<span className="text-soft tabular-nums"><b className={cx('font-medium', tight ? 'text-red' : 'text-ink')}>{size(total)}</b>{room !== undefined && ` de ${size(room)} livres na máquina`}</span></p><Meter className="mt-2.5 h-1.5" part={total} whole={room || total} label="Quanto da RAM livre eles pedem"/>
        <p className="mt-2.5 text-md text-faint">{tight ? 'Não cabe tudo: todos são criados, mas os últimos só ligam com menos RAM ou com outro servidor desligado.' : 'Conta também o que o Java usa além do que é dado ao jogo.'}{catalog && ` Portas abertas para fora: ${catalog.ports}.`}</p></div></Block>
    {asked.length > 0 && <Block title="O que falta preencher" note="o repositório pede, e fica só aqui"><div className="grid grid-cols-2 gap-5 max-md:grid-cols-1">{asked.map(one => <Field key={one.name} label={one.question}><Input required autoComplete="off" spellCheck={false} value={answers[one.name] || ''} onChange={event => setAnswers({...answers, [one.name]: event.target.value})}/></Field>)}</div></Block>}
    <Block title="Antes de criar"><Toggle name="Ligar depois de instalar" on={start} change={() => setStart(!start)}>Cada um liga assim que fica pronto.</Toggle><Toggle name={DAILY} on={backup} change={() => setBackup(!backup)}>{DAILY_IS}</Toggle>
      {needs && <label className="flex cursor-pointer items-start gap-3 pt-4 text-ink"><input className="mt-px size-5 flex-none accent-ink" type="checkbox" checked={eula} onChange={event => setEula(event.target.checked)}/><span>Li e aceito a <a className={LINK} href={EULA} target="_blank" rel="noreferrer">EULA do Minecraft</a>. Os servidores não ligam sem ela.</span></label>}</Block>
    <div className="flex items-center justify-end gap-4 max-md:flex-wrap">{failed && <p className="min-w-0 flex-1 text-red wrap-anywhere max-md:basis-full" role="alert">{failed}</p>}<Button className="min-h-11! max-md:w-full" type="submit" look="main" disabled={busy || !chosen.length || needs && !eula}>{busy ? 'Criando' : 'Criar ' + plural(chosen.length, 'servidor', 'servidores')}</Button></div>
  </form>
}

const SHORT = 'h-10 rounded-field px-3.5'
/** On the phone the table has no header, so each one says what it is. */
const Named = ({name, className, children}: {name: string, className?: string, children: ReactNode}) => <div className={className}><span className="mb-1.5 hidden text-md text-faint max-md:block">{name}</span>{children}</div>
function One({one, row, edit}: {one: Offered, row: Kept, edit: (change: Partial<Kept>) => void}) {
  return <Row><Cell><label className={cx('flex cursor-pointer items-center gap-3', !row.on && 'opacity-50')}><input className="size-5 flex-none accent-ink" type="checkbox" checked={row.on} onChange={event => edit({on: event.target.checked})}/><Mark software={one.software} size={34}/><span className="min-w-0"><b className="block leading-tight font-medium">{one.key}</b><small className="mt-0.5 block text-md text-faint">{(one.version ? one.program + ' ' + one.version : 'Jar do repositório')}</small></span></label></Cell>
    <Cell><Named name="Nome" className="max-md:mt-2.5 max-md:w-[calc(100vw-3.75rem)]"><Input shape={SHORT + ' w-full min-w-36'} aria-label={'Nome de ' + one.key} required maxLength={40} disabled={!row.on} value={row.name} onChange={event => edit({name: event.target.value})}/></Named></Cell>
    <Cell><Named name="Memória RAM" className="max-md:mt-2.5 max-md:w-32"><span className="flex items-center gap-2 text-soft"><Input shape={SHORT + ' w-20'} aria-label={'Memória RAM de ' + one.key + ', em GB'} required inputMode="decimal" autoComplete="off" disabled={!row.on} value={row.memory} onChange={event => edit({memory: event.target.value})}/>GB</span></Named></Cell>
    <Cell><Named name="Porta" className="py-2.5 max-md:mt-2.5 max-md:py-0"><Input shape={SHORT + ' w-24'} aria-label={'Porta de ' + one.key} required inputMode="numeric" pattern="\d{1,5}" title="Só números" autoComplete="off" disabled={!row.on} value={row.port} onChange={event => edit({port: event.target.value})}/>{one.wanted && <small className="mt-1 block text-sm text-faint">A {one.wanted} não está livre</small>}</Named></Cell>
    <Cell><span className="flex items-center gap-2 max-md:mt-3 max-md:mb-1"><span className="hidden text-md text-faint max-md:inline">Quem conecta nele</span>{one.internal ? <Tag>Só o proxy</Tag> : <Tag tone="on">Jogadores</Tag>}</span></Cell></Row>
}
