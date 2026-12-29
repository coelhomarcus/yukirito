import {ArrowLeft, Check, CircleAlert, Copy, FileArchive, FolderOpen, Package, SquareTerminal} from 'lucide-react'
import {useEffect, useRef, useState, type ComponentProps, type FormEvent, type ReactNode} from 'react'
import {useNavigate} from 'react-router'
import {serverPath} from '../address'
import {MissingNote} from '../addons/Missing'
import {PROGRAMS, usual} from '../addons/filters'
import {Picture, RELEASES} from '../addons/parts'
import {api} from '../api/client'
import type {Catalog, Project, SentPack} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {Mark} from '../marks/Mark'
import {TONES} from '../servers/Header'
import {installing, status, useAddress, useServers} from '../state'
import {store} from '../store'
import {Button, Choices, copy, Dot, Failed, Field, Hint, Input, Loading, Modal, Select, Toggle} from '../ui'
import {ADVANCED, Opens} from '../ui/Advanced'
import {Meter} from '../ui/Gauge'
import {cx, LINK} from '../ui/looks'
import {plural, size} from '../words'
import {Bring} from './Bring'
import {STEPS as BRINGING} from './steps'
import {amounts, GROUPS, kindBy, KINDS, suggested, type Kind} from './kinds'
import {fits, reserved, toGigabytes, toMegabytes} from './memory'

/** Two fields next to each other. A single one takes the whole width. */
const PAIR = 'grid grid-cols-2 items-start gap-4 *:only:col-span-full max-md:grid-cols-1'
export const EULA = 'https://aka.ms/MinecraftEULA'
/** What each new server begins with, unless the person doesn't want it. */
export const DAILY = 'Backup todo dia', DAILY_IS = 'De madrugada, a partir das 05:00, com ele ligado ou não. Ficam os 10 últimos, e muda depois em Agenda.'
const FORM = 'creating', open = store<{kind: string, pack?: Pack, sent?: SentPack} | undefined>(undefined)
interface Pack { project: Project, release?: string, wanted?: Wanted }
/** What was being filtered, which the version already chosen has to have too. Empty for any. */
interface Wanted { program: string, minecraft: string }
/** @param kind the one already chosen, which goes straight to the second step */
export const openCreate = (kind = '') => open.set({kind})
/** @param release the version, or none for the usual one */
export const openPack = (project: Project, {release, wanted}: Omit<Pack, 'project'> = {}) => open.set({kind: 'pack', pack: {project, release, wanted}})

/** With a modpack of one's own, which already says the program and the version. */
export const openSentPack = (sent: SentPack) => open.set({kind: 'pack', sent})

/** The window to create a server, opened from the list and from the search. */
export function Create() {
  const shown = open.use(), {data, error} = useWatch('software', {}, 300_000, shown !== undefined), close = () => open.set(undefined)
  if (shown === undefined) return
  return data ? <Steps catalog={data} first={shown.kind} pack={shown.pack} sent={shown.sent} close={close}/> : <Modal title="Criar servidor" close={close}>{error ? <Failed>{error.message}</Failed> : <Loading/>}</Modal>
}

/** What it will be, then how much it takes from the machine, and in the end the address to give to the players. */
function Steps({catalog, first, pack, sent, close}: {catalog: Catalog, first: string, pack?: Pack, sent?: SentPack, close: () => void}) {
  const [kind, setKind] = useState(kindBy(first) || KINDS[0]!), [at, go] = useState<'kind' | 'form'>(first ? 'form' : 'kind'), [made, setMade] = useState<string>(), navigate = useNavigate()
  const choose = (one: Kind) => {
    setKind(one)
    if (!one.to) return go('form')
    close()
    navigate(one.to)
  }
  return made ? <Done id={made} steps={kind.id === 'bring' ? BRINGING : STEPS} close={close}/> : at === 'form' && kind.id === 'bring' ? <Bring catalog={catalog} back={() => go('kind')} close={close} done={setMade}/> : at === 'form' ? <Form key={kind.id} catalog={catalog} kind={kind} pack={pack} sent={sent} back={pack || sent ? undefined : () => go('kind')} close={close} done={setMade}/>
    : <Modal size="large" title="Criar servidor" close={close}><Progress at={0}/><Kinds className="bg-raised hover:bg-hover" choose={choose}/></Modal>
}

/** What a server can be, in groups. Choosing one already goes on. */
export const Kinds = ({className, choose}: {className: string, choose: (kind: Kind) => void}) => <div className="grid gap-5">{GROUPS.map(([title, kinds]) => <section key={title}>
  <h3 className="mb-2.5 text-base tracking-normal text-soft">{title}</h3>
  <div className={cx('grid gap-2 max-md:grid-cols-1', kinds.length > 2 ? 'grid-cols-3' : 'grid-cols-2')}>{kinds.map(one => <KindChoice key={one.id} kind={one} className={cx(className, kinds.length > 2 ? 'md:flex-col' : 'md:items-center')} onClick={() => choose(one)}/>)}</div></section>)}</div>

/** One of the kinds, with the marks of its programs: on top of its name, or beside it on the phone and in a group of only two. */
const KindChoice = ({kind: {id, name, about, programs}, className, ...props}: {kind: Kind} & ComponentProps<'button'>) =>
  <button type="button" {...props} className={cx('flex w-full gap-3.5 rounded-[20px] px-4.5 py-3.5 text-left outline-2 -outline-offset-2 outline-transparent transition focus-visible:outline-offset-2 focus-visible:outline-ink active:scale-[.985] max-md:items-center', className)}>
    <span className="flex flex-none gap-1.5 max-md:order-last max-md:-space-x-3.5">{programs.length || id === 'github' ? (programs.length ? programs : [id]).map(one => <Mark key={one} software={one} size={34}/>) : <span className="grid size-[34px] place-items-center rounded-[11px] bg-lit text-soft">{id === 'bring' ? <FileArchive size={19} aria-hidden/> : <Package size={19} aria-hidden/>}</span>}</span>
    <span className="min-w-0 max-md:flex-1"><b className="block text-lg leading-tight tracking-name text-ink">{name}</b><small className="mt-1 block text-md leading-[1.35] text-soft">{about}</small></span></button>

const STEPS = ['O que vai ser', 'Versão e RAM', 'Pronto']
/** In which of the steps one is. When it changes, the window goes back to the top. With many, only the one of now has its name written, and on the phone it is a line of text: they don't fit. */
export function Progress({at, steps = STEPS}: {at: number, steps?: readonly string[]}) {
  const box = useRef<HTMLDivElement>(null), many = steps.length > 4
  useEffect(() => { box.current?.scrollIntoView({block: 'end'}) }, [at]) //without returning what it gives, which new browsers make a promise
  return <div ref={box} className="mb-6 text-md">{many && <p className="text-faint md:hidden">Passo {at + 1} de {steps.length}: <span className="text-ink">{steps[at]}</span></p>}<ol className={cx('flex items-center gap-2.5', many && 'max-md:hidden')} aria-label="Passos">{steps.map((name, i) => <li key={name} className={cx('flex items-center gap-2.5', i === at ? 'text-ink' : 'text-faint')} aria-current={i === at ? 'step' : undefined}>
    <span className={cx('grid size-6 flex-none place-items-center rounded-full text-sm', i < at || at === steps.length - 1 ? 'bg-green-fill text-white' : i === at ? 'bg-ink text-on-ink' : 'bg-raised')}>{i < at || at === steps.length - 1 ? <Check size={14} aria-hidden/> : i + 1}</span><span className={cx(i !== at && (many ? 'sr-only' : 'max-md:sr-only'))}>{name}</span>{i < steps.length - 1 && <i className={cx('h-px bg-lit', many ? 'w-4' : 'mx-1 w-7 max-md:w-3')} aria-hidden/>}</li>)}</ol></div>
}

const OTHER = 'other'
function Form({catalog: {software, javas, ports}, kind, pack, sent, back, close, done}: {catalog: Catalog, kind: Kind, pack?: Pack, sent?: SentPack, back?: () => void, close: () => void, done: (id: string) => void}) {
  const {state} = useServers(), {room} = state?.machine || {}, most = room === undefined ? undefined : fits(room), programs = software.filter(one => sent ? one.id === sent.software : pack ? one.id in PROGRAMS : kind.programs.includes(one.id)).sort((a, b) => kind.programs.indexOf(a.id) - kind.programs.indexOf(b.id))
  const [name, setName] = useState((pack?.project.title || sent?.title || '').slice(0, 40).trim()), [program, setProgram] = useState(programs[0]!), [picked, pick] = useState(pack?.release || ''), [amount, setAmount] = useState(() => String(suggested(kind, most))), [typed, setTyped] = useState('')
  const [eula, setEula] = useState(false), [start, setStart] = useState(true), [backup, setBackup] = useState(true), [port, setPort] = useState(''), [java, setJava] = useState('0'), [internal, setInternal] = useState(false)
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState('')
  const own = program.id === 'custom', {data: list, error, isPlaceholderData} = useWatch('versions', {software: program.id}, 600_000, !own && !pack && !sent), versions = isPlaceholderData ? undefined : list
  const {data: packs, error: silent} = useWatch('modpack', {project: pack?.project.project || ''}, 600_000, !!pack), release = packs && (packs.releases.find(one => one.id === picked) || usual(packs, pack?.wanted))
  const version = versions?.versions.includes(picked) ? picked : versions?.recommended || versions?.versions[0] || '', megabytes = amount === OTHER ? toMegabytes(typed) : Number(amount), tight = !!megabytes && room !== undefined && reserved(megabytes) > room
  async function send(event: FormEvent) {
    event.preventDefault()
    if (!megabytes) return setFailed('A memória RAM é um número, como 2 ou 2,5.')
    setBusy(true)
    setFailed('')
    try {
      const {id} = await api('create', {name: name.trim(), ...sent ? {own: sent.id} : pack ? {pack: release!.id} : {software: program.id, version: own ? '' : version}, memory: megabytes, eula: !program.proxy && eula, start: !own && start, backup, internal, ...port && {port: Number(port)}, ...java !== '0' && {java: Number(java)}})
      await refresh('state')
      return done(id)
    } catch (e) {
      setFailed((e as Error).message)
    }
    setBusy(false)
  }
  return <Modal size="large" title="Criar servidor" close={close} foot={<>{failed && <p className="min-w-0 flex-1 text-red wrap-anywhere max-md:basis-full" role="alert">{failed}</p>}{back ? <Button icon={ArrowLeft} disabled={busy} onClick={back}>Voltar</Button> : <Button disabled={busy} onClick={close}>Cancelar</Button>}<Button type="submit" form={FORM} look="main" disabled={busy || !name.trim() || (pack ? !release : !sent && !own && !version) || !program.proxy && !eula}>{busy ? 'Criando' : 'Criar servidor'}</Button></>}>
    <Progress at={1}/>
    <form id={FORM} className="grid grid-cols-1 gap-5" onSubmit={send}>
      {pack && <div className="flex items-center gap-4"><Picture className="size-14 rounded-[16px]" size={26} icon={pack.project.icon}/><div className="min-w-0"><h3 className="text-lg leading-tight tracking-name wrap-anywhere text-ink">{pack.project.title}</h3><p className="mt-0.5 text-soft">Modpack</p></div></div>}
      {sent && <div className="flex items-center gap-4"><Mark software={sent.software} size={56}/><div className="min-w-0"><h3 className="text-lg leading-tight tracking-name wrap-anywhere text-ink">{sent.title} {sent.version}</h3><p className="mt-0.5 text-soft">Modpack seu, para o {PROGRAMS[sent.software]} {sent.minecraft}, com {plural(sent.mods, 'mod', 'mods')}</p></div></div>}
      <Field label="Nome"><Input required autoFocus maxLength={40} autoComplete="off" placeholder="Por exemplo, Sobrevivência" value={name} onChange={event => setName(event.target.value)}/></Field>
      {pack ? <Field label="Versão do modpack" hint={release && `Roda no ${PROGRAMS[release.software]} ${release.minecraft}, que ele mesmo pede.${release.type === 'release' ? '' : ' Ainda está em teste e pode ter erros.'}`}>{packs ? packs.releases.length ? <Select options={packs.releases.map(one => [one.id, `${one.version}${RELEASES[one.type] && ', ' + RELEASES[one.type].toLowerCase()}, Minecraft ${one.minecraft}`] as const)} value={release?.id || ''} change={pick}/> : <Input disabled value="Nenhuma funciona num servidor daqui"/> : <Input disabled value={silent ? 'Não respondeu' : 'Procurando'}/>}{silent && !packs && <Hint bad>{silent.message}</Hint>}</Field>
      : programs.length > 1 && <Field group label="Programa"><div className={cx('grid gap-2 max-md:grid-cols-1', programs.length > 2 ? 'grid-cols-3' : 'grid-cols-2')} role="radiogroup" aria-label="Programa">{programs.map(one => <button key={one.id} type="button" role="radio" aria-checked={one === program} onClick={() => { setProgram(one); pick('') }}
        className="flex min-h-15 min-w-0 items-center gap-3 rounded-field bg-raised px-3 py-2.5 text-left outline-2 -outline-offset-2 outline-transparent transition hover:bg-hover focus-visible:outline-offset-2 focus-visible:outline-ink active:scale-[.985] aria-checked:outline-ink"><Mark software={one.id} size={36}/><span className="min-w-0"><b className="block leading-tight">{one.name}</b><small className="mt-0.5 block text-sm leading-[1.3] font-normal text-soft">{one === programs[0] ? 'Recomendado' : one.about}</small></span></button>)}</div></Field>}
      {!own && !pack && !sent && <Field label={program.proxy ? `Versão do ${program.name}` : 'Versão do Minecraft'} hint={!program.proxy && 'Os jogadores entram com esta mesma versão.'}>{versions ? <Select options={versions.versions.map(one => [one, one] as const)} value={version} change={pick}/> : <Input disabled value={error ? 'Não respondeu' : 'Procurando'}/>}{error && !versions && <Hint bad>{error.message}</Hint>}</Field>}
      <Field group label="Memória RAM" hint={[room !== undefined && `A máquina tem ${size(room)} de RAM livre.`, pack ? 'Os modpacks grandes pedem 6 GB ou mais: a página dele costuma dizer.' : sent && 'Os modpacks grandes pedem 6 GB ou mais.'].filter(Boolean).join(' ')}><div className="flex flex-wrap items-center gap-2.5"><Choices label="Memória RAM" options={[...amounts(kind, most).map(mb => [String(mb), size(mb)] as const), [OTHER, 'Outra'] as const]} value={amount} change={setAmount}/>
        {amount === OTHER && <span className="flex items-center gap-2.5 font-normal"><Input shape="h-10 w-28 rounded-field px-4" autoFocus inputMode="decimal" autoComplete="off" aria-label="Memória RAM, em GB" placeholder={toGigabytes(kind.memory)} value={typed} onChange={event => setTyped(event.target.value)}/>GB</span>}</div></Field>
      {tight && <p className="flex gap-2.5 rounded-field bg-yellow/8 px-3.5 py-[11px] text-sm text-[#ffe2ab]"><CircleAlert className="mt-px flex-none text-yellow" size={17} aria-hidden/>{most ? `Essa RAM não cabe agora: ele é criado, mas só liga com até ${toGigabytes(most)} GB ou com outro servidor desligado.` : 'Não sobra RAM na máquina: ele é criado, mas só liga com outro servidor desligado.'}</p>}
      <details className={ADVANCED}><summary><Opens/>Avançado</summary><div className="grid grid-cols-1 gap-5">
        <div className={PAIR}><Field label="Porta" hint={internal ? 'De 1024 a 65535.' : `De ${ports}. Vazia, é a primeira livre.`}><Input inputMode="numeric" pattern="\d{1,5}" title="Só números" autoComplete="off" placeholder="Automática" value={port} onChange={event => setPort(event.target.value)}/></Field>
          <Field label="Versão do Java"><Select options={[['0', 'O que a versão pede'], ...javas.map(one => [String(one), 'Java ' + one] as const)]} value={java} change={setJava}/></Field></div>
        <Field group label="Quem conecta nele" hint={internal ? 'Só os servidores desta máquina, como um Velocity, que leva os jogadores até ele.' : 'Os jogadores entram direto pelo endereço dele.'}><Choices label="Quem conecta nele" options={[[false, 'Jogadores'], [true, 'Só o proxy']]} value={internal} change={setInternal}/></Field>
        {!own && <Toggle boxed name="Ligar depois de instalar" on={start} change={() => setStart(!start)}>A instalação aparece no console dele.</Toggle>}</div></details>
      <Toggle boxed name={DAILY} on={backup} change={() => setBackup(!backup)}>{DAILY_IS}</Toggle>
      {!program.proxy && <label className="flex cursor-pointer items-start gap-3 text-ink"><input className="mt-px size-5 flex-none accent-ink" type="checkbox" checked={eula} onChange={event => setEula(event.target.checked)}/><span>Li e aceito a <a className={LINK} href={EULA} target="_blank" rel="noreferrer">EULA do Minecraft</a>. O servidor não liga sem ela.</span></label>}
    </form></Modal>
}

/** It exists: how the installation goes and the address to give to the players. */
function Done({id, steps, close}: {id: string, steps: readonly string[], close: () => void}) {
  const navigate = useNavigate(), {state} = useServers(), addressOf = useAddress(), server = state?.servers.find(one => one.id === id)
  const leave = (inside: string) => () => { close(); navigate(serverPath(id, inside)) }
  if (!server) return <Modal size="large" title="Criar servidor" close={close}><Loading/></Modal>
  const {name, software, internal, error, problem, pack} = server, own = software === 'custom', address = addressOf(server), [mood, said] = status(server), step = installing(server), wrong = server.install === 'FAILED' ? error : server.state === 'OFF' ? problem : undefined
  const about: ReactNode = internal ? 'É o endereço que se põe no proxy: só os servidores desta máquina chegam nele.' : <>Passe este endereço para os seus amigos. No Minecraft, eles abrem <b className="text-ink">Multijogador</b>, <b className="text-ink">Adicionar servidor</b>, e colam ele.</>
  return <Modal size="large" title="Criar servidor" close={close} foot={<><Button onClick={close}>Fechar</Button>{own ? <Button look="main" icon={FolderOpen} onClick={leave('arquivos')}>Enviar o server.jar</Button> : <Button look="main" icon={SquareTerminal} onClick={leave('')}>Abrir o console</Button>}</>}>
    <Progress at={steps.length - 1} steps={steps}/>
    <div className="flex items-center gap-4"><Mark software={software} size={48}/><div className="min-w-0 flex-1"><h3 className="text-lg leading-tight tracking-name wrap-anywhere text-ink">{name}</h3>
      <p className={cx('mt-1 flex flex-wrap items-center gap-x-2 text-md', own ? 'text-soft' : TONES[mood])} role="status">{own ? 'Criado. Falta o programa: envie o seu jar com o nome server.jar.' : <><Dot mood={mood}/>{said}{step && <span className="text-soft tabular-nums">{step.value} {step.of}</span>}</>}</p></div></div>
    {step && <Meter className="mt-4 h-1.5" part={step.part} whole={step.whole} label="Quanto já baixou"/>}
    {wrong && <p className="mt-3 wrap-anywhere text-[#ffb3b5]">{wrong}</p>}
    <div className="mt-4 empty:hidden *:mb-0"><MissingNote server={server} close={close}/></div>
    <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[20px] bg-raised py-4 pr-4 pl-5"><div className="min-w-0 flex-1 max-md:basis-full"><small className="block text-md text-soft">Endereço</small><b className="block text-xl leading-tight tracking-title wrap-anywhere text-ink">{address}</b></div><Button className="bg-lit! hover:bg-picked!" icon={Copy} onClick={() => copy(address, 'Endereço copiado.')}>Copiar</Button></div>
    <p className="mt-3 max-w-[70ch]">{about}</p>
    {pack?.own && <p className="mt-3 max-w-[70ch]">Antes, cada um instala os mesmos mods. Em <b className="text-ink">Mods</b>, o <b className="text-ink">Pacote para quem joga</b> é o arquivo para mandar a eles.</p>}
    {pack && !pack.own && <p className="mt-3 max-w-[70ch]">{pack.needed ? <>Antes, cada um instala o <b className="text-ink">{pack.title} {pack.version}</b> no próprio Minecraft.</> : 'Segundo o autor do modpack, quem joga não precisa instalar nada.'} <a className={LINK} href={'https://modrinth.com/modpack/' + pack.slug} target="_blank" rel="noreferrer">Ver no Modrinth</a></p>}</Modal>
}
