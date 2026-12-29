import {Archive, CalendarClock, CircleAlert, Globe, Pause, Pencil, Play, Plus, Power, RotateCw, Square, TerminalSquare, Trash2, type LucideIcon} from 'lucide-react'
import {useState, type FormEvent} from 'react'
import {api} from '../api/client'
import type {Schedule, ScheduleDraft, Server, Task, TaskAction} from '../api/types'
import {put, useWatch} from '../api/watch'
import {Link, useNavigate, useParams, useSearchParams} from 'react-router'
import {serverPath} from '../address'
import {ask, attempt, Back, Block, Button, Choice, Choices, Empty, Failed, Field, Glyph, Heading, Input, Loading, Modal, More, Note, Switch, Tag, tell, Toggle} from '../ui'
import {AT_END, cx, LINE, SURFACE} from '../ui/looks'
import {moment} from '../words'
import {dayOf, DAYS, EVERY, fromCron, near, said, toCron, type Simple} from './plan'

/** What can happen by itself. */
const ACTIONS: Record<TaskAction, {name: string, icon: LucideIcon, about: string}> = {
  COMMAND: {name: 'Mandar um comando', icon: TerminalSquare, about: 'O mesmo que digitar no console.'},
  BACKUP: {name: 'Fazer backup', icon: Archive, about: 'Com o nome que você der. Os mais velhos saem sozinhos, menos os protegidos.'},
  WORLD: {name: 'Fazer backup só do mundo', icon: Globe, about: 'Menor que um de tudo: sem os plugins, os mods e as configurações.'},
  RESTART: {name: 'Reiniciar', icon: RotateCw, about: 'Quem estiver jogando sai. Para avisar antes, ponha um comando say numa tarefa de cima.'},
  STOP: {name: 'Desligar', icon: Square, about: 'Continua desligado até alguém ligar, ou até outra tarefa.'},
  START: {name: 'Ligar', icon: Power, about: 'Não faz nada se ele já estiver ligado.'}
}
const hasText = (action: TaskAction) => action === 'COMMAND' || action === 'BACKUP' || action === 'WORLD'
const MOST_TASKS = 10, LONGEST_PAUSE = 900

const to = (server: string, id?: number) => serverPath(server, 'agenda' + (id === undefined ? '' : '/' + id))
/** Sends a whole one, with what changed in it. */
const save = async (server: string, schedule: ScheduleDraft & {id?: number}) => {
  const {id, name, minute, hour, day, month, week, active, once, online, tasks} = schedule, answer = await api('setagenda', {...id !== undefined && {id}, server, name, minute, hour, day, month, week, active, once, online, tasks})
  await put(['agenda', {server}], {schedules: answer.schedules})
  return answer.saved
}

/** One of the schedules, open. */
export function OpenedPage({server}: {server: Server}) {
  const {data, error} = useWatch('agenda', {server: server.id}, 5000), {schedule} = useParams(), opened = data?.schedules.find(one => String(one.id) === schedule)
  return opened ? <Opened server={server} schedule={opened}/> : <><Back to={to(server.id)}>Agenda</Back>{data ? <Empty icon={CalendarClock}>Isso já saiu da agenda.</Empty> : error ? <Failed>{error.message}</Failed> : <Loading/>}</>
}

/** What is worth setting up in a server that has nothing yet. */
const IDEAS: [name: string, about: string, plan: Pick<ScheduleDraft, 'minute' | 'hour'>, task: Task][] = [
  ['Backup todo dia', 'Às 05:00, com o servidor ligado ou não.', {minute: '0', hour: '5'}, {action: 'BACKUP', text: 'Da madrugada', pause: 0}],
  ['Reiniciar todo dia', 'Às 06:00, para o servidor não ficar pesado.', {minute: '0', hour: '6'}, {action: 'RESTART', text: '', pause: 0}],
  ['Avisar no chat', 'De hora em hora, com a mensagem que você quiser.', {minute: '0', hour: '*'}, {action: 'COMMAND', text: 'say Obrigado por jogar!', pause: 0}]
]
const draftOf = ([name, , plan, task]: typeof IDEAS[number]): ScheduleDraft => ({name, ...plan, day: '*', month: '*', week: '*', active: true, once: false, online: task.action !== 'BACKUP', tasks: [task]})

/** What a server does by itself, on a set day and time. */
export function AgendaPage({server}: {server: Server}) {
  const {data, error} = useWatch('agenda', {server: server.id}, 5000), own = data?.schedules || [], [address, setAddress] = useSearchParams(), idea = IDEAS.find(([, , , {action}]) => action === address.get('novo')), [adding, add] = useState<ScheduleDraft | true | undefined>(idea && draftOf(idea))
  function close() {
    add(undefined)
    if (address.size) setAddress({}, {replace: true})
  }
  return <><Heading part title="Agenda" about="O que o servidor faz sozinho, no dia e na hora marcados."><Button look="main" icon={Plus} onClick={() => add(true)}>Novo agendamento</Button></Heading>
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : own.length ? <section className={SURFACE + ' py-2.5!'}><ul>{own.map(one => <Item key={one.id} server={server.id} schedule={one}/>)}</ul></section>
      : <><h3 className="mb-2.5 text-soft">Nada marcado ainda. Por onde começar?</h3><ul className="grid grid-cols-3 gap-gap max-md:grid-cols-1">{IDEAS.map(one => { const Icon = ACTIONS[one[3].action].icon; return <li key={one[0]}><button type="button" className="flex size-full flex-col gap-3 rounded-surface bg-card p-pad text-left transition hover:bg-raised active:scale-[.985] max-md:flex-row max-md:items-center" onClick={() => add(draftOf(one))}><Glyph icon={Icon}/><span><b className="block text-lg leading-tight tracking-name">{one[0]}</b><small className="mt-1 block text-md text-soft">{one[1]}</small></span></button></li> })}</ul></>}
    {adding && <Form server={server} idea={adding === true ? undefined : adding} close={close}/>}
  </>
}

/** What it does, in a phrase. */
const deeds = (tasks: Task[]) => tasks.map(({action, text}) => action === 'COMMAND' ? `Mandar o comando “${text}”` : ACTIONS[action].name).join(', depois ')

/** The things done to a schedule, from the list and from its page. */
function useDeeds(server: string, schedule: Schedule) {
  const [busy, setBusy] = useState(false), {id, name, tasks, active} = schedule, key = ['agenda', {server}]
  async function act(action: () => Promise<unknown>, done: string) {
    setBusy(true)
    const good = await attempt(action, done)
    setBusy(false)
    return good
  }
  return {
    busy, act,
    turn: () => act(() => save(server, {...schedule, active: !active}), active ? `“${name}” está pausado.` : `“${name}” voltou a acontecer.`),
    async wipe() {
      return await ask('Apagar este agendamento?', `“${name}” não acontece mais.`, 'Apagar') && act(async () => put(key, await api('dropagenda', {id, name, server})), 'Agendamento apagado.')
    },
    async run() {
      const stops = tasks.some(task => task.action === 'RESTART' || task.action === 'STOP')
      if (await ask('Rodar agora?', stops ? 'Quem estiver jogando sai.' : 'As tarefas acontecem agora, na ordem. A próxima vez não muda.', 'Rodar agora', stops)) await act(async () => put(key, await api('runagenda', {id, name, server})), 'Começou.')
    }
  }
}

/** A schedule in the list. Clicking anywhere opens it, except on what turns it on and off and on its menu. */
function Item({server, schedule}: {server: string, schedule: Schedule}) {
  const {id, name, tasks, active, next, error, running} = schedule, {busy, turn, wipe, run} = useDeeds(server, schedule), navigate = useNavigate(), {icon} = ACTIONS[tasks.find(one => one.action !== 'COMMAND')?.action || 'COMMAND'] //a command before the others is almost always a warning
  return <li className={LINE + ' relative min-h-19! before:absolute before:inset-y-0 before:-inset-x-bleed before:rounded-field before:transition-colors hover:before:bg-white/3 has-[[data-open]]:z-3 max-md:flex-wrap max-md:py-3.5!'}>
    <span className={cx('relative flex min-w-0 flex-1 items-center gap-4', !active && 'opacity-55')}><Glyph icon={icon}/><span className="min-w-0"><Link className="block font-medium wrap-anywhere before:absolute before:inset-0" to={to(server, id)}>{name}</Link><small className="line-clamp-1 text-md text-faint">{deeds(tasks)}</small>{error && <small className="line-clamp-2 text-md text-red">Da última vez: {error}</small>}</span></span>
    <span className="relative w-72 flex-none max-md:order-1 max-md:w-full max-md:pl-15 pointer-events-none"><span className="block wrap-anywhere">{said(schedule, schedule.once)}</span><small className="block text-md text-faint">{running ? <span className="text-yellow">Acontecendo agora</span> : !active ? 'Pausado' : next ? 'Próxima: ' + near(next) : 'Não vai acontecer mais'}</small></span>
    <span className="relative flex flex-none items-center gap-3"><Switch label={(active ? 'Pausar ' : 'Ativar ') + name} on={active} change={turn} disabled={busy}/>
      <More className={AT_END} title={'Mais de ' + name}><Choice icon={Pencil} onClick={() => navigate(to(server, id))}>Abrir e mudar</Choice><Choice icon={Play} disabled={busy || running} onClick={run}>Rodar agora</Choice><Choice icon={Trash2} bad disabled={busy} onClick={wipe}>Apagar</Choice></More></span></li>
}

/** A schedule: when it happens, what it does in each step, and the buttons. */
function Opened({server, schedule}: {server: Server, schedule: Schedule}) {
  const {name, next, last, active, error, running, tasks} = schedule, when = said(schedule, schedule.once), [open, setOpen] = useState<'edit' | number>(), navigate = useNavigate(), {busy, act, turn, wipe, run} = useDeeds(server.id, schedule)
  const change = (next: Task[], done: string) => act(() => save(server.id, {...schedule, tasks: next}), done)
  return <><Back to={to(server.id)}>Agenda</Back>
    <Heading part title={name}><Button icon={Play} disabled={busy || running} onClick={run}>Rodar agora</Button><Button icon={Pencil} disabled={busy} onClick={() => setOpen('edit')}>Editar</Button><More className="relative" title={'Mais de ' + name}><Choice icon={active ? Pause : Play} disabled={busy} onClick={turn}>{active ? 'Pausar' : 'Ativar'}</Choice><Choice icon={Trash2} bad disabled={busy} onClick={async () => { if (await wipe()) navigate(to(server.id)) }}>Apagar</Choice></More></Heading>
    {!active && <Note act={<Button small disabled={busy} onClick={turn}>Ativar</Button>}>Está pausado: não acontece até você ativar.</Note>}
    {error && <Note tone="bad" icon={CircleAlert}>Da última vez: {error}</Note>}
    <dl className={cx(SURFACE, 'mb-gap grid grid-cols-3 gap-x-8 gap-y-4 max-md:grid-cols-1')}>{[['Quando', when], ['Próxima vez', running ? 'Acontecendo agora' : next && active ? near(next) : 'Nenhuma'], ['Última vez', last ? moment(last) : 'Nunca']].map(([what, value]) => <div key={what}><dt className="text-md text-soft">{what}</dt><dd className="mt-0.5 text-lg wrap-anywhere">{value}</dd></div>)}</dl>
    <Block title="O que acontece" note={tasks.length > 1 && 'uma tarefa depois da outra, até a primeira que falhar'} flush aside={<Button small icon={Plus} disabled={busy || tasks.length >= MOST_TASKS} onClick={() => setOpen(tasks.length)}>Nova tarefa</Button>}><ol>{tasks.map((task, i) => {
      const {name, icon} = ACTIONS[task.action]
      return <li key={i} className={LINE + ' min-h-17!'}><Glyph icon={icon}/><span className="min-w-0 flex-1 wrap-anywhere"><b>{name}</b>{task.text && (task.action === 'COMMAND' ? <code className="mt-0.5 block font-mono text-sm text-soft">{task.text}</code> : <small className="mt-0.5 block text-md text-faint">{task.text}</small>)}</span>{task.pause > 0 && <Tag>espera {task.pause} s antes</Tag>}
        <span className="flex flex-none"><Button look="quiet" icon={Pencil} title="Mudar a tarefa" disabled={busy} onClick={() => setOpen(i)}/><Button className={AT_END} look="quiet" icon={Trash2} title={tasks.length === 1 ? 'A única tarefa não sai: apague o agendamento' : 'Tirar a tarefa'} disabled={busy || tasks.length === 1} onClick={async () => { if (await ask('Tirar esta tarefa?', `“${name}” sai deste agendamento.`, 'Tirar')) await change(tasks.filter((_, at) => at !== i), 'Tarefa tirada.') }}/></span></li>
    })}</ol></Block>
    {open === 'edit' && <Form server={server} schedule={schedule} close={() => setOpen(undefined)}/>}
    {typeof open === 'number' && <TaskForm proxy={server.proxy} first={open === 0} task={tasks[open]} busy={busy} close={() => setOpen(undefined)} send={task => change(open < tasks.length ? tasks.map((one, i) => i === open ? task : one) : [...tasks, task], open < tasks.length ? 'Tarefa mudada.' : 'Tarefa nova.')}/>}
  </>
}

const BLANK: Task = {action: 'COMMAND', text: '', pause: 0}
const isReady = (task: Task) => task.action !== 'COMMAND' || !!task.text.trim()

/** The name and the time. A new one starts from what happens, its first task. @param idea what a new one already comes with */
function Form({server, schedule, idea, close}: {server: Server, schedule?: Schedule, idea?: ScheduleDraft, close: () => void}) {
  const start = schedule || idea, simple = start ? fromCron(start, start.once) : undefined
  const [name, setName] = useState(start?.name || ''), [plan, setPlan] = useState<Simple>(simple || {often: 'week', days: EVERY, date: dayOf(Date.now()), hour: ''}), [raw, setRaw] = useState(!!start && !simple)
  const [cron, setCron] = useState(start ? {minute: start.minute, hour: start.hour, day: start.day, month: start.month, week: start.week} : {minute: '0', hour: '5', day: '*', month: '*', week: '*'})
  const [active, setActive] = useState(schedule?.active ?? true), [online, setOnline] = useState(start?.online ?? true), [once, setOnce] = useState(schedule?.once ?? false), [task, setTask] = useState(start?.tasks[0] || BLANK), [busy, setBusy] = useState(false)
  const navigate = useNavigate(), {often, days, date, hour} = plan, set = (part: Partial<Simple>) => setPlan({...plan, ...part})
  async function send(event: FormEvent) {
    event.preventDefault()
    const when = raw ? cron : toCron(plan)
    if (!when) return tell('Escolha o dia e a hora.')
    setBusy(true)
    let saved = 0
    if (await attempt(async () => { saved = await save(server.id, {...schedule && {id: schedule.id}, name: name.trim() || ACTIONS[task.action].name, ...when, active, once: raw ? once : often === 'once', online, tasks: schedule?.tasks || [task]}) }, schedule ? 'Agendamento mudado.' : 'Entrou na agenda.')) {
      close()
      navigate(to(server.id, saved))
    }
    setBusy(false)
  }
  function switchTo(next: boolean) {
    const now = toCron(plan)
    if (next && now) setCron(now)
    if (next) setOnce(often === 'once')
    if (!next) setPlan(fromCron(cron, once) || plan)
    setRaw(next)
  }
  const called = <Field label="Nome" hint={schedule ? undefined : 'Pode ficar vazio.'}><Input required={!!schedule} maxLength={60} placeholder={ACTIONS[task.action].name} value={name} onChange={event => setName(event.target.value)}/></Field>
  return <Modal title={schedule ? 'Editar o agendamento' : 'Novo agendamento'} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button type="submit" form="marking" look="main" disabled={busy || !schedule && !isReady(task)}>{schedule ? 'Salvar' : 'Criar'}</Button></>}><form id="marking" className="grid grid-cols-1 gap-5" onSubmit={send}>
    {!schedule && <TaskFields first proxy={server.proxy} task={task} change={next => { setTask(next); if (next.action !== task.action && name === idea?.name) setName('') }}/>}
    {schedule && called}
    <Field group label="Quando"><Choices label="Como marcar" options={[[false, 'Dia e hora'], [true, 'Avançado (cron)']]} value={raw} change={switchTo}/></Field>
    {raw ? <><div className="grid grid-cols-5 gap-2.5 max-md:grid-cols-2">{([['minute', 'Minuto'], ['hour', 'Hora'], ['day', 'Dia do mês'], ['month', 'Mês'], ['week', 'Dia da semana']] as const).map(([key, label]) => <Field key={key} className="text-md whitespace-nowrap" label={label}><Input required autoComplete="off" spellCheck={false} pattern="[0-9*,\/\-]{1,40}" title="*, um número, 1-5, 1,3 ou */10" value={cron[key]} onChange={event => setCron({...cron, [key]: event.target.value.replace(/\s/g, '')})}/></Field>)}</div>
      <p className="text-faint">* é sempre, */10 é de 10 em 10, 1-5 é de 1 a 5, e 1,3 é só esses. Na semana, domingo é 0.</p><Toggle boxed name="Só uma vez" on={once} change={() => setOnce(!once)}>Desliga depois de acontecer.</Toggle></>
      : <><Choices label="Quantas vezes" options={[['week', 'Toda semana'], ['once', 'Uma vez']]} value={often} change={often => set({often})}/>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">{often === 'week' ? <div className="flex gap-1 max-md:w-full" role="group" aria-label="Dias">{DAYS.map((name, i) => <button key={name} type="button" className="h-10 min-w-11 rounded-full bg-raised px-[9px] font-medium text-faint transition hover:text-ink active:scale-94 aria-pressed:bg-picked aria-pressed:text-white max-md:h-11 max-md:min-w-0 max-md:flex-1 max-md:px-0" aria-pressed={!!(days >> i & 1)} onClick={() => days !== 1 << i && set({days: days ^ 1 << i})}>{name}</button>)}</div>
          : <Field label="Dia"><Input className="scheme-dark" type="date" required min={dayOf(Date.now())} value={date} onChange={event => set({date: event.target.value})}/></Field>}
          <Field label="Hora"><Input className="scheme-dark" shape="h-11 w-32 rounded-field px-4" type="time" required value={hour} onChange={event => set({hour: event.target.value})}/></Field></div></>}
    {raw && <p className="text-soft">Vai acontecer: <span className="text-ink">{said(cron, once)}</span></p>}
    {!schedule && called}
    <Toggle boxed name="Só com o servidor ligado" on={online} change={() => setOnline(!online)}>Com ele desligado, espera a próxima vez.</Toggle>
    {schedule && <Toggle boxed name="Ativo" on={active} change={() => setActive(!active)}>Pausado, ele fica guardado e não acontece.</Toggle>}
  </form></Modal>
}

function TaskForm({first, proxy, task, busy, send, close}: {first: boolean, proxy?: boolean, task?: Task, busy: boolean, send: (task: Task) => Promise<boolean>, close: () => void}) {
  const [now, change] = useState(task || BLANK)
  return <Modal title={task ? 'Mudar a tarefa' : 'Nova tarefa'} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button type="submit" form="tasking" look="main" disabled={busy || !isReady(now)}>{task ? 'Salvar' : 'Criar'}</Button></>}>
    <form id="tasking" className="grid grid-cols-1 gap-5" onSubmit={async event => { event.preventDefault(); if (await send(now)) close() }}><TaskFields first={first} proxy={proxy} task={now} change={change}/></form></Modal>
}

/** What happens, the text if it has one, and how long it waits. A proxy has no world. The first one has nothing to wait for. */
function TaskFields({first, proxy, task: {action, text, pause}, change}: {first: boolean, proxy?: boolean, task: Task, change: (task: Task) => void}) {
  return <>
    <Field group label="O que acontece" hint={ACTIONS[action].about}><div className="grid grid-cols-2 gap-2 max-md:grid-cols-1" role="radiogroup" aria-label="O que acontece">{(Object.keys(ACTIONS) as TaskAction[]).filter(one => one !== 'WORLD' || !proxy).map(one => { const {name, icon: Icon} = ACTIONS[one]; return <button key={one} type="button" role="radio" aria-checked={one === action} className="flex min-h-12 items-center gap-3 rounded-field bg-raised px-4 text-left font-medium text-soft outline-2 -outline-offset-2 outline-transparent transition hover:bg-hover hover:text-ink aria-checked:text-ink aria-checked:outline-ink" onClick={() => one === action || change({action: one, text: '', pause})}><Icon className="flex-none text-faint" size={18} aria-hidden/>{name}</button> })}</div></Field>
    {action === 'COMMAND' ? <Field label="Comando"><Input required maxLength={1000} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="say Oi" value={text} onChange={event => change({action, text: event.target.value, pause})}/></Field>
      : hasText(action) && <Field label="Nome do backup" hint="Pode ficar vazio."><Input maxLength={60} autoComplete="off" placeholder="Da madrugada" value={text} onChange={event => change({action, text: event.target.value, pause})}/></Field>}
    {!first && <Field label="Esperar antes, em segundos" hint="Conta do fim da tarefa de cima."><Input type="number" required min={0} max={LONGEST_PAUSE} value={pause} onChange={event => change({action, text, pause: event.target.valueAsNumber || 0})}/></Field>}
  </>
}
