import {ChevronRight, CircleAlert} from 'lucide-react'
import {useState, type FormEvent} from 'react'
import {useNavigate} from 'react-router'
import {serverPath} from '../address'
import {api} from '../api/client'
import type {Catalog} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {kindIn, Mark} from '../marks/Mark'
import {useServers} from '../state'
import {store} from '../store'
import {Button, Choices, Failed, Field, Hint, Input, Loading, Modal, Select, Toggle} from '../ui'
import {cx, LINK} from '../ui/looks'
import {fits, reserved, toGigabytes, toMegabytes} from './memory'
import {Share} from './Share'

/** Two fields next to each other. A single one takes the whole width. */
const PAIR = 'grid grid-cols-2 items-start gap-4 *:only:col-span-full max-md:grid-cols-1'
const EULA = 'https://aka.ms/MinecraftEULA', FORM = 'creating', open = store<string | undefined>(undefined)
/** @param program the one already chosen */
export const openCreate = (program = '') => open.set(program)

/** The window to create a server, opened from the list and from the search. */
export function Create() {
  const shown = open.use(), {data, error} = useWatch('software', {}, 300_000, shown !== undefined), close = () => open.set(undefined)
  if (shown === undefined) return
  return data ? <Form catalog={data} first={shown} close={close}/> : <Modal title="Criar servidor" close={close}>{error ? <Failed>{error.message}</Failed> : <Loading/>}</Modal>
}

/** The programs to choose from: the mark of each one, its name and what it is for. */
export const PROGRAMS = 'grid grid-cols-4 gap-2 max-md:grid-cols-2', PROGRAM = 'flex min-w-0 items-center gap-3 text-left transition active:scale-[.985] max-md:gap-2.5'
export const ProgramName = ({id, name}: {id: string, name: string}) => <span className="min-w-0"><b className="block leading-tight">{name}</b><small className="block text-sm leading-[1.3] font-normal text-soft">{kindIn(id)}</small></span>
/** What few people change, behind a line that opens. */
export const ADVANCED = 'group [&>summary]:flex [&>summary]:min-h-8 [&>summary]:w-fit [&>summary]:cursor-pointer [&>summary]:list-none [&>summary]:items-center [&>summary]:gap-2 [&>summary]:rounded-lg [&>summary]:font-medium [&>summary]:text-soft [&>summary]:hover:text-ink open:[&>summary]:mb-3.5'
export const Opens = () => <ChevronRight className="transition-[rotate] duration-200 ease-soft group-open:rotate-90" size={16} aria-hidden/>

function Form({catalog: {software, javas, ports}, first, close}: {catalog: Catalog, first: string, close: () => void}) {
  const navigate = useNavigate(), {state} = useServers(), {room, memory: whole} = state?.machine || {}, most = room === undefined ? undefined : fits(room)
  const [name, setName] = useState(''), [program, setProgram] = useState(software.find(one => one.id === first) || software[0]!), [picked, pick] = useState(''), [typed, setMemory] = useState<string>()
  const [eula, setEula] = useState(false), [start, setStart] = useState(true), [port, setPort] = useState(''), [java, setJava] = useState('0'), [internal, setInternal] = useState(false)
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState('')
  const own = program.id === 'custom', {data: list, error, isPlaceholderData} = useWatch('versions', {software: program.id}, 600_000, !own), versions = isPlaceholderData ? undefined : list
  const version = versions?.versions.includes(picked) ? picked : versions?.recommended || versions?.versions[0] || '', memory = typed ?? toGigabytes(program.proxy ? 512 : Math.min(2048, Math.max(1024, most ?? 2048))), megabytes = toMegabytes(memory), takes = megabytes && reserved(megabytes), tight = !!takes && room !== undefined && takes > room
  async function send(event: FormEvent) {
    event.preventDefault()
    if (!megabytes) return setFailed('A memória RAM é um número, como 2 ou 2,5.')
    setBusy(true)
    setFailed('')
    try {
      const {id} = await api('create', {name: name.trim(), software: program.id, version: own ? '' : version, memory: megabytes, eula: program.proxy || eula, start: !own && start, internal, ...port && {port: Number(port)}, ...java !== '0' && {java: Number(java)}})
      await refresh('state')
      close()
      navigate(serverPath(id))
    } catch (e) {
      setFailed((e as Error).message)
    }
    setBusy(false)
  }
  return <Modal size="large" title="Criar servidor" close={close} foot={<>{failed && <p className="min-w-0 flex-1 text-red wrap-anywhere max-md:basis-full" role="alert">{failed}</p>}<Button onClick={close}>Cancelar</Button><Button type="submit" form={FORM} look="main" disabled={busy || !name.trim() || !own && !version || !program.proxy && !eula}>{busy ? 'Criando' : 'Criar servidor'}</Button></>}>
    <form id={FORM} className="grid grid-cols-1 gap-5" onSubmit={send}>
      <Field label="Nome"><Input required autoFocus maxLength={40} autoComplete="off" placeholder="Por exemplo, Sobrevivência" value={name} onChange={event => setName(event.target.value)}/></Field>
      <div className="flex min-w-0 flex-col gap-2 font-medium text-ink"><span id="program">Programa</span><div className={PROGRAMS} role="radiogroup" aria-labelledby="program">{software.map(one => <button key={one.id} type="button" role="radio" className={cx(PROGRAM, 'min-h-15 rounded-field bg-raised px-3 py-2.5 outline-2 -outline-offset-2 outline-transparent hover:bg-hover focus-visible:outline-offset-2 focus-visible:outline-ink aria-checked:outline-ink max-md:px-2.5')} aria-checked={one.id === program.id} onClick={() => { setProgram(one); pick('') }}><Mark software={one.id} size={36}/><ProgramName id={one.id} name={one.name}/></button>)}</div><Hint>{program.about}</Hint></div>
      <div className={PAIR}>
        {!own && <Field label={program.proxy ? `Versão do ${program.name}` : 'Versão do Minecraft'}>{versions ? <Select options={versions.versions.map(one => [one, one] as const)} value={version} change={pick}/> : <Input disabled value={error ? 'Não respondeu' : 'Procurando'}/>}{error && !versions && <Hint bad>{error.message}</Hint>}</Field>}
        <Field label="Memória RAM, em GB"><Input required inputMode="decimal" autoComplete="off" value={memory} onChange={event => setMemory(event.target.value)}/></Field>
      </div>
      {takes && <Share takes={takes} room={room} whole={whole}/>}
      {tight && <p className="flex gap-2.5 rounded-field bg-yellow/8 px-3.5 py-[11px] text-sm text-[#ffe2ab]"><CircleAlert className="mt-px flex-none text-yellow" size={17} aria-hidden/>{most ? `Essa RAM não cabe agora: ele é criado, mas só liga com até ${toGigabytes(most)} GB ou com outro servidor desligado.` : 'Não sobra RAM na máquina: ele é criado, mas só liga com outro servidor desligado.'}</p>}
      <details className={ADVANCED}><summary><Opens/>Avançado</summary><div className="grid grid-cols-1 gap-5">
        <div className={PAIR}><Field label="Porta" hint={internal ? 'De 1024 a 65535.' : `De ${ports}. Vazia, é a primeira livre.`}><Input inputMode="numeric" pattern="\d{1,5}" title="Só números" autoComplete="off" placeholder="Automática" value={port} onChange={event => setPort(event.target.value)}/></Field>
          <Field label="Versão do Java"><Select options={[['0', 'O que a versão pede'], ...javas.map(one => [String(one), 'Java ' + one] as const)]} value={java} change={setJava}/></Field></div>
        <Field group label="Quem conecta nele" hint={internal ? 'Só os servidores desta máquina, como um Velocity, que leva os jogadores até ele.' : 'Os jogadores entram direto pelo endereço dele.'}><Choices label="Quem conecta nele" options={[[false, 'Jogadores'], [true, 'Só o proxy']]} value={internal} change={setInternal}/></Field>
        {!own && <Toggle boxed name="Ligar depois de instalar" on={start} change={() => setStart(!start)}>A instalação aparece no console dele.</Toggle>}</div></details>
      {!program.proxy && <label className="flex cursor-pointer items-start gap-3 text-ink"><input className="mt-px size-5 flex-none accent-ink" type="checkbox" checked={eula} onChange={event => setEula(event.target.checked)}/><span>Li e aceito a <a className={LINK} href={EULA} target="_blank" rel="noreferrer">EULA do Minecraft</a>. O servidor não liga sem ela.</span></label>}
    </form></Modal>
}
