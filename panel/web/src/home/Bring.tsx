// A server that somebody already had in another place: it is sent as a .zip, and each delicate thing of it is chosen here before it is created.
import {ArrowLeft, ArrowRight, CircleAlert, FileArchive, LoaderCircle, Upload} from 'lucide-react'
import {useEffect, useRef, useState, type FormEvent, type ReactNode} from 'react'
import {api, uploadId, uploadServer} from '../api/client'
import type {Catalog, SentServer} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {Mark} from '../marks/Mark'
import {useServers} from '../state'
import {guard, store} from '../store'
import {Button, Choices, Field, Glyph, Hint, Input, Modal, Note, Select, tell, Toggle} from '../ui'
import {Meter} from '../ui/Gauge'
import {LINK} from '../ui/looks'
import {bytes, plural, size} from '../words'
import {asked, beginning, hasBackup, hasBuild, isSame, memoryOf, MEMORY, missing, openable, OTHER, readKept, REVIEW, SEND, STEPS, stepsOf, WHAT, WHERE, WHO, type Chosen, type Kept} from './steps'
import {DAILY, DAILY_IS, EULA, Progress} from './Create'
import {deeds} from '../agenda/deeds'
import {said} from '../agenda/plan'
import {fits, reserved, toGigabytes} from './memory'
import {Share} from './Share'

const FORM = 'bringing', KEPT = 'yukirito-envio', TITLE = 'Importar um servidor'
const PROGRAMS = ['paper', 'purpur', 'vanilla', 'fabric', 'forge', 'neoforge']
const sending = store(false)
guard(sending.get)

const keep = (kept?: Kept) => kept ? localStorage.setItem(KEPT, JSON.stringify(kept)) : localStorage.removeItem(KEPT)

/** @param done with the id of the server, when it is already being made */
export function Bring({catalog, back, close, done}: {catalog: Catalog, back: () => void, close: () => void, done: (id: string) => void}) {
  const [came, setCame] = useState<{sent: SentServer, file: string}>()
  return came ? <Choose key={came.sent.id} catalog={catalog} {...came} close={close} done={id => { keep(); done(id) }}/> : <Send back={back} close={close} done={(sent, file) => setCame({sent, file})}/>
}

/** Closing the window only pauses it: what arrived is kept for some hours, and the same file goes on from there. */
function Send({back, close, done}: {back: () => void, close: () => void, done: (sent: SentServer, file: string) => void}) {
  const input = useRef<HTMLInputElement>(null), control = useRef<AbortController>(undefined)
  const [kept, setKept] = useState(() => readKept(localStorage.getItem(KEPT))), [arrived, setArrived] = useState<{size: number, sent?: SentServer}>()
  const [now, setNow] = useState<{file: File, sent: number, waiting?: boolean}>(), [failed, setFailed] = useState<{text: string, file?: File}>()
  useEffect(() => {
    if (kept) api('uploaded', {id: kept.id}).then(({size, done}) => {
      if (size || done?.brought) return setArrived({size, sent: done?.brought})
      keep()
      setKept(undefined)
    }).catch(() => {}) //it is only an offer
    return () => control.current?.abort()
  }, [])
  async function send(file: File) {
    const own = control.current = new AbortController(), id = isSame(kept, file) ? kept!.id : uploadId(), one = {id, name: file.name, size: file.size, at: file.lastModified}
    if (kept && kept.id !== id) void api('dropupload', {id: kept.id}).catch(() => {}) //only one waits
    keep(one)
    setKept(one)
    setArrived(undefined)
    setFailed(undefined)
    setNow({file, sent: 0})
    sending.set(true)
    try {
      const sent = await uploadServer(file, id, (sent, waiting) => setNow({file, sent, waiting}), own.signal)
      if (!own.signal.aborted) done(sent, file.name)
    } catch (e) {
      if (!own.signal.aborted) {
        const {size} = await api('uploaded', {id}).catch(() => ({size: 1})) //without an answer, it may still be there
        setFailed({text: (e as Error).message, file: size ? file : undefined})
      }
    }
    sending.set(false)
    setNow(undefined)
  }
  function drop() {
    control.current?.abort()
    if (kept) void api('dropupload', {id: kept.id}).catch(() => {})
    keep()
    setKept(undefined)
    setArrived(undefined)
    setFailed(undefined)
  }
  function leave() {
    if (now) tell('O envio parou. Para continuar de onde estava, abra de novo e escolha o mesmo arquivo em até 6 horas.', true)
    close()
  }
  return <Modal size="large" title={TITLE} close={leave} foot={now ? <Button onClick={drop}>Cancelar o envio</Button> : <><Button icon={ArrowLeft} onClick={back}>Voltar</Button>
    {arrived?.sent ? <Button look="main" onClick={() => done(arrived.sent!, kept!.name)}>Continuar<ArrowRight size={17} aria-hidden/></Button> : failed?.file ? <Button look="main" onClick={() => send(failed.file!)}>Continuar o envio</Button> : <Button look="main" icon={Upload} onClick={() => input.current!.click()}>Escolher o .zip</Button>}</>}>
    <Progress at={SEND} steps={STEPS}/>
    <input ref={input} type="file" accept=".zip,application/zip" hidden onChange={event => {
      const file = event.target.files?.[0]
      event.target.value = '' //the same one can be chosen again
      if (file) void send(file)
    }}/>
    {now ? <div><div className="mb-4 flex items-center gap-3.5"><Glyph icon={now.waiting ? LoaderCircle : FileArchive}/><div className="min-w-0"><h3 className="wrap-anywhere text-ink">{now.file.name}</h3>
        <p className="tabular-nums" role="status">{now.waiting ? 'Sem conexão, tentando de novo' : now.sent < now.file.size ? `${bytes(now.sent)} de ${bytes(now.file.size)}` : 'Vendo o que tem nele'}</p></div></div>
        <Meter className="h-1.5" part={now.sent} whole={now.file.size} label="Quanto já foi enviado"/><p className="mt-4 max-w-[70ch] text-md text-faint">Se a internet cair, ele continua de onde parou.</p></div>
      : <div className="grid grid-cols-1 gap-4">
        {failed && <Note className="" tone="bad" icon={CircleAlert} role="alert">{failed.text}</Note>}
        {!failed && arrived && kept && <div className="flex flex-wrap items-center gap-3.5 rounded-[20px] bg-raised px-4.5 py-3.5"><FileArchive className="flex-none" size={22} aria-hidden/><div className="min-w-0 flex-1"><h3 className="wrap-anywhere text-ink">{kept.name}</h3><p className="text-md">{arrived.sent ? 'Já foi enviado, e falta só escolher as opções.' : `Já chegaram ${bytes(arrived.size)} de ${bytes(kept.size)}. Escolha o mesmo arquivo para continuar.`}</p></div><Button small className="bg-lit! hover:bg-picked!" onClick={drop}>Apagar</Button></div>}
        {(failed || !arrived?.sent) && <><p className="max-w-[70ch]">Escolha o .zip que outro painel como este exportou, em <b className="text-ink">Configurações</b>, <b className="text-ink">Geral</b>. Ou compacte a pasta inteira do servidor em um <b className="text-ink">.zip</b>: a que tem o server.properties. Antes, desligue ele, para o mundo vir como está.</p>
        <ul className="grid list-disc gap-1.5 pl-5"><li>Servem os de Paper, Purpur, Spigot, Vanilla, Fabric, Forge e NeoForge. Um Velocity ou um jar próprio, só exportado.</li><li>O mundo, os plugins ou mods e as configurações vêm. O programa é baixado de novo, da fonte oficial.</li><li>Nada é ligado agora: nos próximos passos, você escolhe a RAM, quem entra e o endereço.</li></ul>
        <p className="max-w-[70ch] text-md text-faint">Plugins e mods são programas. Só traga um servidor de quem você confia.</p></>}</div>}</Modal>
}

function Choose({catalog: {software, ports}, sent, file, close, done}: {catalog: Catalog, sent: SentServer, file: string, close: () => void, done: (id: string) => void}) {
  const [step, go] = useState(WHAT), [chosen, setChosen] = useState(() => beginning(sent, file)), [busy, setBusy] = useState(false), [failed, setFailed] = useState('')
  const {state} = useServers(), {room, memory: whole} = state?.machine || {}, set = (part: Partial<Chosen>) => { setChosen({...chosen, ...part}); setFailed('') }
  async function next(event: FormEvent) {
    event.preventDefault()
    const wrong = missing(step, chosen, sent, room === undefined ? undefined : whole)
    if (wrong) return setFailed(wrong)
    setFailed('')
    if (step < REVIEW) return go(step + 1)
    setBusy(true)
    try {
      const {id} = await api('create', asked(chosen, sent))
      await refresh('state')
      return done(id)
    } catch (e) {
      setFailed((e as Error).message)
    }
    setBusy(false)
  }
  const parts: Record<number, ReactNode> = {
    [WHAT]: <What {...{sent, chosen, set}} programs={(sent.proxy ? [sent.software] : sent.software === 'custom' ? [...PROGRAMS, 'custom'] : PROGRAMS).flatMap(id => software.filter(one => one.id === id))}/>, [MEMORY]: <Memory {...{sent, chosen, set, room, whole}}/>, [WHO]: <Who {...{sent, chosen, set}}/>,
    [WHERE]: <Where {...{sent, chosen, set, ports}}/>, [REVIEW]: <Review {...{sent, chosen, set}} program={software.find(one => one.id === chosen.software)?.name || ''}/>
  }
  return <Modal size="large" title={TITLE} close={close} foot={<>{failed && <p className="min-w-0 flex-1 text-red wrap-anywhere max-md:basis-full" role="alert">{failed}</p>}
    <Button icon={step > WHAT ? ArrowLeft : undefined} disabled={busy} onClick={() => { setFailed(''); step > WHAT ? go(step - 1) : close() }}>{step > WHAT ? 'Voltar' : 'Fechar'}</Button>
    <Button type="submit" form={FORM} look="main" disabled={busy}>{step < REVIEW ? <>Continuar<ArrowRight size={17} aria-hidden/></> : busy ? 'Criando' : 'Criar servidor'}</Button></>}>
    <Progress at={step} steps={stepsOf(sent)}/><form id={FORM} key={step} className="grid grid-cols-1 gap-5" noValidate onSubmit={next}>{parts[step]}</form></Modal>
}

interface Part { sent: SentServer, chosen: Chosen, set: (part: Partial<Chosen>) => void }

/** A line of what is known, with its name. */
const Known = ({name, children}: {name: string, children: ReactNode}) => <div className="flex gap-4 py-2 not-first:border-t not-first:border-line max-md:flex-col max-md:gap-0.5"><dt className="w-44 flex-none text-faint">{name}</dt><dd className="min-w-0 flex-1 wrap-anywhere text-ink">{children}</dd></div>

function What({sent, chosen, set, programs}: Part & {programs: Catalog['software']}) {
  const [other, setOther] = useState(!sent.software || !sent.version && sent.software !== 'custom'), {data, error, isPlaceholderData} = useWatch('versions', {software: chosen.software}, 600_000, !!chosen.software && chosen.software !== 'custom'), versions = isPlaceholderData ? undefined : data && openable(data.versions, sent.world)
  const absent = !!versions && !!chosen.version && !versions.includes(chosen.version), picking = other || absent, program = programs.find(one => one.id === chosen.software)
  const count = (on: number, off: number, one: string, many: string) => plural(on, one, many) + (off ? ` e ${plural(off, 'desligado', 'desligados')}` : '')
  return <><Field label="Nome"><Input maxLength={40} autoComplete="off" value={chosen.name} onChange={event => set({name: event.target.value})}/></Field>
    {picking ? <><Field label="Programa" hint={sent.software ? undefined : 'Não deu para reconhecer qual ele usava. Escolha o mesmo, ou os plugins e mods não funcionam.'}><Select options={[...chosen.software ? [] : [['', 'Escolha'] as const], ...programs.map(one => [one.id, one.name] as const)]} value={chosen.software} change={software => set({software, version: software === sent.software ? sent.version : ''})}/></Field>
        {chosen.software && chosen.software !== 'custom' && <Field label={sent.proxy ? 'Versão do programa' : 'Versão do Minecraft'} hint={sent.world ? `O mundo é do ${sent.world}, e só abre nela ou em uma mais nova.` : 'Escolha a mesma que ele usava.'}>{versions ? <Select options={[...!chosen.version || absent ? [[chosen.version, absent ? `${chosen.version}, que não existe para este programa` : 'Escolha'] as const] : [], ...versions.map(one => [one, one] as const)]} value={chosen.version} change={version => set({version})}/> : <Input disabled value={error ? 'Não respondeu' : 'Procurando'}/>}{error && !versions && <Hint bad>{error.message}</Hint>}</Field>}</>
      : <div className="flex items-center gap-4"><Mark software={chosen.software} size={52}/><div className="min-w-0 flex-1"><h3 className="text-lg leading-tight tracking-name text-ink">{program?.name} {chosen.version}</h3><p className="mt-0.5">{sent.like ? `Ele usava o ${sent.like}` : sent.exported ? 'Exportado de um painel como este' : 'Reconhecido pelos arquivos'}</p></div>{!sent.proxy && <Button small onClick={() => setOther(true)}>Trocar</Button>}</div>}
    {sent.like && chosen.software === 'paper' && <Note className="" tone="warn" icon={CircleAlert}>O painel não instala o {sent.like}. O Paper roda os mesmos plugins, e converte o mundo ao ligar. Guarde o seu .zip, para poder voltar.</Note>}
    {hasBuild(chosen, sent) && <Field group label={`Compilação do ${program?.name}`} hint={chosen.same ? 'É a que os mods dele já usavam.' : 'Pode corrigir erros, e algum mod pode não aceitar.'}><Choices label="Compilação" options={[[true, `A mesma, ${sent.build}`], [false, 'A mais nova']]} value={chosen.same} change={same => set({same})}/></Field>}
    <dl>{sent.world && <Known name="Mundo">Do Minecraft {sent.world}{sent.players > 0 && `, com ${plural(sent.players, 'jogador salvo', 'jogadores salvos')}`}</Known>}
      {sent.mods + sent.modsOff > 0 && <Known name="Mods">{count(sent.mods, sent.modsOff, 'ligado', 'ligados')}</Known>}{sent.plugins + sent.pluginsOff > 0 && <Known name="Plugins">{count(sent.plugins, sent.pluginsOff, 'ligado', 'ligados')}</Known>}
      <Known name="O que vem">{bytes(sent.size)}</Known>{sent.left > 0 && <Known name="O que fica de fora">{bytes(sent.left)}: {chosen.software === 'custom' ? 'os logs' : 'o programa, os scripts e os logs'}</Known>}</dl></>
}

const BRINGS = [['yes', 'Trazer'], ['no', 'Deixar de fora']] as const

function Memory({sent, chosen, set, room, whole}: Part & {room?: number, whole?: number}) {
  const memory = memoryOf(chosen), most = room === undefined ? undefined : fits(room), limit = whole ? fits(whole - 256) : undefined, amounts = (sent.proxy ? [512, 1024, 2048] : [2048, 4096, 6144, 8192]).filter(mb => limit === undefined || mb <= limit), tight = !!memory && room !== undefined && reserved(memory) > room
  return <><p className="max-w-[70ch]">{sent.memory > 0 ? <>Lá, ele podia usar até <b className="text-ink">{size(sent.memory)}</b> de RAM. Aqui isso não vale: escolha pelo que esta máquina tem.</> : 'Não deu para saber quanta RAM ele usava. Escolha pelo que esta máquina tem.'}</p>
    <Field group label="Memória RAM" hint={[limit !== undefined && `Nesta máquina, um servidor pode usar até ${toGigabytes(limit)} GB.`, most !== undefined && most !== limit && (most ? `Agora cabem ${toGigabytes(most)} GB.` : 'Agora não sobra nada: há outros ligados.'), sent.mods > 100 && 'Com tantos mods, menos de 6 GB costuma faltar.'].filter(Boolean).join(' ')}><div className="flex flex-wrap items-center gap-2.5"><Choices label="Memória RAM" options={[...amounts.map(mb => [String(mb), size(mb)] as const), [OTHER, 'Outra'] as const]} value={chosen.amount} change={amount => set({amount})}/>
      {chosen.amount === OTHER && <span className="flex items-center gap-2.5 font-normal"><Input shape="h-10 w-28 rounded-field px-4" autoFocus inputMode="decimal" autoComplete="off" aria-label="Memória RAM, em GB" value={chosen.typed} onChange={event => set({typed: event.target.value})}/>GB</span>}</div></Field>
    {memory ? <Share takes={reserved(memory)} room={room} whole={whole}/> : undefined}
    {tight && memory! <= (limit ?? Infinity) && <Note className="" tone="warn" icon={CircleAlert}>Essa RAM não cabe agora: ele é criado, mas só liga com outro servidor desligado.</Note>}
    {!!memory && memory < sent.memory && <Note className="">É menos do que ele usava lá. Se faltar, o painel avisa, e um botão dá mais.</Note>}
    {sent.flags && <Toggle boxed name="Trazer as opções do Java" on={chosen.flags} change={() => set({flags: !chosen.flags})}>Foram feitas para a outra máquina, e o servidor pode nem ligar com elas. São estas:<span className="mt-1 block font-mono text-sm wrap-anywhere">{sent.flags}</span></Toggle>}
    {!!sent.variables?.length && <Field group label="Variáveis de ambiente" hint={`Podem mudar como ele funciona, e ter senhas de lá: ${sent.variables.join(', ')}.`}><Choices label="Variáveis de ambiente" options={BRINGS} value={chosen.variables} change={variables => set({variables})}/></Field>}</>
}

function Who({sent, chosen, set}: Part) {
  const was = sent.online ? 'official' : 'any', any = chosen.accounts === 'any', changed = !!chosen.accounts && chosen.accounts !== was
  return <><Field group label="Quais contas entram" hint={any ? `A Mojang não confere: entra qualquer um com qualquer nome, até o de um OP. Só use ${sent.proxy ? '' : 'atrás de um proxy ou '}com um plugin de login.` : chosen.accounts ? 'A Mojang confere a conta de quem entra.' : `Lá, ${sent.online ? 'só entravam contas originais' : 'entrava qualquer conta, até sem ser original'}.`}><Choices label="Quais contas entram" options={[['official', 'Só contas originais'], ['any', 'Qualquer conta']]} value={chosen.accounts} change={accounts => set({accounts})}/></Field>
    {changed && sent.players > 0 && <Note className="" tone="warn" icon={CircleAlert}>É diferente de como era lá. O jogo passa a ver cada jogador como outra pessoa: eles voltam sem os itens, no começo do mundo e sem OP.</Note>}
    {!sent.proxy && <><Field group label="Operadores" hint={sent.operators.length ? 'Um operador (OP) pode usar todos os comandos do jogo. Só continua quem você marcar.' : undefined}>{sent.operators.length ? <ul className="flex flex-wrap gap-2">{sent.operators.map(name => <li key={name}><label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-full bg-raised py-2 pr-4.5 pl-3.5 transition-colors hover:bg-hover"><input className="size-5 flex-none accent-ink" type="checkbox" checked={chosen.operators.includes(name)} onChange={() => set({operators: chosen.operators.includes(name) ? chosen.operators.filter(one => one !== name) : [...chosen.operators, name]})}/>{name}</label></li>)}</ul> : <p className="font-normal text-soft">Ele não tinha nenhum.</p>}</Field>
    {changed && chosen.operators.length > 0 && <Note className="" tone="warn" icon={CircleAlert}>Como as contas mudam, dê OP de novo em Jogadores a quem você marcou.</Note>}
    {any && !changed && chosen.operators.length > 0 && <Note className="" tone="warn" icon={CircleAlert}>Com qualquer conta, quem entrar com o nome de {chosen.operators[0]} manda no servidor.</Note>}
    <p className="max-w-[70ch] text-md text-faint">{sent.whitelist ? `A whitelist vem ligada, com ${plural(sent.allowed, 'pessoa', 'pessoas')}.` : 'A whitelist vem desligada: entra quem tiver o endereço.'} Muda depois em Jogadores.</p></>}</>
}

function Where({sent, chosen, set, ports}: Part & {ports: string}) {
  return <><Field label="Porta" hint={`${chosen.internal ? 'De 1024 a 65535.' : `De ${ports}. Vazia, é a primeira livre.`}${sent.port ? ` Lá, era a ${sent.port}.` : ''}`}><Input inputMode="numeric" autoComplete="off" placeholder="Automática" value={chosen.port} onChange={event => set({port: event.target.value})}/></Field>
    <Field group label="Quem conecta nele" hint={chosen.internal ? 'Só os servidores desta máquina, como um Velocity, que leva os jogadores até ele.' : 'Os jogadores entram direto pelo endereço dele.' + (sent.internal ? ' Lá, só o proxy conectava.' : '')}><Choices label="Quem conecta nele" options={[[false, 'Jogadores'], [true, 'Só o proxy']]} value={chosen.internal} change={internal => set({internal})}/></Field>
    {!!sent.voice && <Field group label="Chat de voz" hint={chosen.voice === 'yes' ? 'Ganha a próxima porta livre, aberta para fora, e a configuração dele já muda para ela.' : chosen.voice ? 'O jogo funciona, e o chat de voz não conecta.' : `Ele tem um chat de voz, que usava a porta ${sent.voice}. Aqui, só conecta com uma porta aberta para ele.`}><Choices label="Chat de voz" options={[['yes', 'Abrir uma porta'], ['no', 'Deixar sem']]} value={chosen.voice} change={voice => set({voice})}/></Field>}
    {!!sent.extra?.length && <Field group label="Portas extras" hint={`Ficam abertas para fora, para o que os plugins ou mods abrem: ${sent.extra.map(({port, use}) => use ? `${port} (${use})` : port).join(', ')}. Uma que já tem dono aqui vira a próxima livre, e o console diz qual.`}><Choices label="Portas extras" options={[['yes', 'Abrir'], ['no', 'Deixar sem']]} value={chosen.extra} change={extra => set({extra})}/></Field>}
    {!!sent.schedules?.length && <Field group label="Agenda" hint="É o que ele faz sozinho, na hora marcada. Leia os comandos antes de trazer: eles rodam como se você digitasse no console."><ul className="grid gap-2 font-normal">{sent.schedules.map((one, i) => <li key={i} className="rounded-field bg-raised px-4 py-2.5 wrap-anywhere"><span className="text-ink">{one.name}</span><small className="block text-md text-soft">{said(one, one.once)}{!one.active && ', pausado'}: {deeds(one.tasks)}</small></li>)}</ul><Choices label="Agenda" options={BRINGS} value={chosen.schedules} change={schedules => set({schedules})}/></Field>}</>
}

function Review({sent, chosen, set, program}: Part & {program: string}) {
  return <><dl><Known name="Servidor">{chosen.name.trim()}, no {program} {chosen.version}{hasBuild(chosen, sent) && chosen.same && `, compilação ${sent.build}`}</Known><Known name="Memória RAM">Até {size(memoryOf(chosen)!)}</Known>
      {sent.flags && <Known name="Opções do Java">{chosen.flags ? 'Vêm as de lá' : 'Ficam de fora'}</Known>}<Known name="Contas">{chosen.accounts === 'official' ? 'Só as originais' : 'Qualquer uma'}</Known>
      {!sent.proxy && <Known name="Operadores">{chosen.operators.join(', ') || 'Nenhum'}</Known>}<Known name="Porta">{chosen.port.trim() || 'A primeira livre'}{chosen.internal && ', só para o proxy'}</Known>{!!sent.voice && <Known name="Chat de voz">{chosen.voice === 'yes' ? 'Com uma porta aberta' : 'Sem porta'}</Known>}
      {!!sent.extra?.length && <Known name="Portas extras">{chosen.extra === 'yes' ? 'Abertas' : 'Ficam de fora'}</Known>}{!!sent.schedules?.length && <Known name="Agenda">{chosen.schedules === 'yes' ? 'Vem a de lá' : 'Fica de fora'}</Known>}{!!sent.variables?.length && <Known name="Variáveis">{chosen.variables === 'yes' ? 'Vêm as de lá' : 'Ficam de fora'}</Known>}
      {sent.remote && <Known name="Controle de fora (RCON)">Fica desligado</Known>}</dl>
    <Toggle boxed name="Ligar quando terminar" on={chosen.start} change={() => set({start: !chosen.start})}>{chosen.start ? 'Liga sozinho, assim que tudo estiver no lugar.' : 'Fica desligado, para você conferir os arquivos antes.'}</Toggle>
    {!hasBackup(chosen, sent) && <Toggle boxed name={DAILY} on={chosen.backup} change={() => set({backup: !chosen.backup})}>{DAILY_IS}</Toggle>}
    {!sent.proxy && <label className="flex cursor-pointer items-start gap-3 text-ink"><input className="mt-px size-5 flex-none accent-ink" type="checkbox" checked={chosen.eula} onChange={event => set({eula: event.target.checked})}/><span>Li e aceito a <a className={LINK} href={EULA} target="_blank" rel="noreferrer">EULA do Minecraft</a>. O servidor não liga sem ela.</span></label>}</>
}
