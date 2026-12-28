import {ChevronRight, CircleAlert} from 'lucide-react'
import {useState, type FormEvent} from 'react'
import {go} from '../address'
import {api} from '../api/client'
import type {Catalog} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {kindIn, Mark} from '../marks/Mark'
import {useServers} from '../state'
import {store} from '../store'
import {Button, Choices, Failed, Field, Input, Loading, Modal, Select, Toggle} from '../ui'
import {fits, reserved, toGigabytes, toMegabytes} from './memory'
import {Share} from './Share'

const EULA = 'https://aka.ms/MinecraftEULA', FORM = 'creating', open = store<string | undefined>(undefined)
/** @param program the one already chosen */
export const openCreate = (program = '') => open.set(program)

/** The window to create a server, opened from the list and from the search. */
export function Create() {
  const shown = open.use(), {data, error} = useWatch('software', {}, 300_000, shown !== undefined), close = () => open.set(undefined)
  if (shown === undefined) return
  return data ? <Form catalog={data} first={shown} close={close}/> : <Modal title="Criar servidor" close={close}>{error ? <Failed>{error.message}</Failed> : <Loading/>}</Modal>
}

function Form({catalog: {software, javas, ports}, first, close}: {catalog: Catalog, first: string, close: () => void}) {
  const {state} = useServers(), {room, memory: whole} = state?.machine || {}, most = room === undefined ? undefined : fits(room)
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
      go('servidor', id)
    } catch (e) {
      setFailed((e as Error).message)
    }
    setBusy(false)
  }
  return <Modal className="create" title="Criar servidor" close={close} foot={<>{failed && <p className="bad" role="alert">{failed}</p>}<Button onClick={close}>Cancelar</Button><Button type="submit" form={FORM} look="main" disabled={busy || !name.trim() || !own && !version || !program.proxy && !eula}>{busy ? 'Criando' : 'Criar servidor'}</Button></>}>
    <form id={FORM} className="stack" onSubmit={send}>
      <Field label="Nome"><Input required autoFocus maxLength={40} autoComplete="off" placeholder="Por exemplo, Sobrevivência" value={name} onChange={event => setName(event.target.value)}/></Field>
      <div className="field"><span id="program">Programa</span><div className="programs" role="radiogroup" aria-labelledby="program">{software.map(one => <button key={one.id} type="button" role="radio" className="option program" aria-checked={one.id === program.id} onClick={() => { setProgram(one); pick('') }}><Mark software={one.id} size={36}/><span><b>{one.name}</b><small>{kindIn(one.id)}</small></span></button>)}</div><small>{program.about}</small></div>
      <div className="pair">
        {!own && <Field label={program.proxy ? `Versão do ${program.name}` : 'Versão do Minecraft'}>{versions ? <Select options={versions.versions.map(one => [one, one] as const)} value={version} change={pick}/> : <Input disabled value={error ? 'Não respondeu' : 'Procurando'}/>}{error && !versions && <small className="bad">{error.message}</small>}</Field>}
        <Field label="Memória RAM, em GB"><Input required inputMode="decimal" autoComplete="off" value={memory} onChange={event => setMemory(event.target.value)}/></Field>
      </div>
      {takes && <Share takes={takes} room={room} whole={whole}/>}
      {tight && <p className="heed"><CircleAlert size={17} aria-hidden/>{most ? `Essa RAM não cabe agora: ele é criado, mas só liga com até ${toGigabytes(most)} GB ou com outro servidor desligado.` : 'Não sobra RAM na máquina: ele é criado, mas só liga com outro servidor desligado.'}</p>}
      <details className="advanced"><summary><ChevronRight size={16} aria-hidden/>Avançado</summary><div className="stack">
        <div className="pair"><Field label="Porta" hint={internal ? 'De 1024 a 65535.' : `De ${ports}. Vazia, é a primeira livre.`}><Input inputMode="numeric" pattern="\d{1,5}" title="Só números" autoComplete="off" placeholder="Automática" value={port} onChange={event => setPort(event.target.value)}/></Field>
          <Field label="Versão do Java"><Select options={[['0', 'O que a versão pede'], ...javas.map(one => [String(one), 'Java ' + one] as const)]} value={java} change={setJava}/></Field></div>
        <div className="field"><span>Quem conecta nele</span><Choices label="Quem conecta nele" options={[[false, 'Jogadores'], [true, 'Só o proxy']]} value={internal} change={setInternal}/><small>{internal ? 'Só os servidores desta máquina, como um Velocity, que leva os jogadores até ele.' : 'Os jogadores entram direto pelo endereço dele.'}</small></div>
        {!own && <Toggle name="Ligar depois de instalar" on={start} change={() => setStart(!start)}>A instalação aparece no console dele.</Toggle>}</div></details>
      {!program.proxy && <label className="agree"><input type="checkbox" checked={eula} onChange={event => setEula(event.target.checked)}/><span>Li e aceito a <a className="link" href={EULA} target="_blank" rel="noreferrer">EULA do Minecraft</a>. O servidor não liga sem ela.</span></label>}
    </form></Modal>
}
