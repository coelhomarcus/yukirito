import {Archive, ArrowLeft, CalendarClock, ChevronRight, Pencil, Play, Plus, Power, RotateCw, Square, TerminalSquare, Trash2, type LucideIcon} from 'lucide-react'
import {useState, type FormEvent} from 'react'
import {api} from '../api/client'
import type {Schedule, ScheduleDraft, Server, Task, TaskAction} from '../api/types'
import {put, useWatch} from '../api/watch'
import {go, link} from '../address'
import {ask, attempt, Block, Button, Choices, Empty, Failed, Field, Heading, Input, Loading, Modal, Select, Tag, tell, Toggle} from '../ui'
import {clock, moment} from '../words'
import {cronText, day, dayOf, DAYS, EVERY, fromCron, said, toCron, type Simple} from './plan'
import './agenda.css'

/** What can happen by itself. */
const ACTIONS: Record<TaskAction, {name: string, icon: LucideIcon, about: string}> = {
  COMMAND: {name: 'Mandar um comando', icon: TerminalSquare, about: 'O mesmo que digitar no console.'},
  BACKUP: {name: 'Fazer backup', icon: Archive, about: 'Com o nome que você der. Os mais velhos saem sozinhos, menos os protegidos.'},
  RESTART: {name: 'Reiniciar', icon: RotateCw, about: 'Quem estiver jogando sai. Para avisar antes, ponha um comando say numa tarefa de cima.'},
  STOP: {name: 'Desligar', icon: Square, about: 'Continua desligado até alguém ligar, ou até outra tarefa.'},
  START: {name: 'Ligar', icon: Power, about: 'Não faz nada se ele já estiver ligado.'}
}
const OPTIONS = (Object.keys(ACTIONS) as TaskAction[]).map(one => [one, ACTIONS[one].name] as const)
const hasText = (action: TaskAction) => action === 'COMMAND' || action === 'BACKUP'
const MOST_TASKS = 10, LONGEST_PAUSE = 900

const to = (server: string, id?: number) => link('servidor', `${server}/agenda${id === undefined ? '' : '/' + id}`)
/** Sends a whole one, with what changed in it. */
const save = async (server: string, schedule: ScheduleDraft & {id?: number}) => {
  const {id, name, minute, hour, day, month, week, active, once, online, tasks} = schedule, answer = await api('setagenda', {...id !== undefined && {id}, server, name, minute, hour, day, month, week, active, once, online, tasks})
  await put(['agenda', {server}], {schedules: answer.schedules})
  return answer.saved
}

/** What a server does by itself, on a set day and time, or one of these open. */
export function AgendaPage({server, path}: {server: Server, path: string}) {
  const {data, error} = useWatch('agenda', {server: server.id}, 5000), [adding, add] = useState(false), own = data?.schedules || [], opened = own.find(one => String(one.id) === path)
  if (path && data) return opened ? <Opened server={server} schedule={opened}/> : <><Back server={server.id}/><Empty icon={CalendarClock}>Isso já saiu da agenda.</Empty></>
  return <><Heading title="Agenda" about="O que o servidor faz sozinho, no dia e na hora marcados."><Button look="main" icon={Plus} onClick={() => add(true)}>Novo agendamento</Button></Heading>
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : !own.length ? <Empty icon={CalendarClock}>Nada marcado. Um bom começo é um backup todo dia de madrugada.</Empty>
      : <section className="block"><table className="tight schedules"><thead><tr><th>Nome</th><th>Quando</th><th>Próxima</th><th>Última</th><th>Estado</th><th/></tr></thead><tbody>{own.map(one => <tr key={one.id} className="opens" onClick={event => (event.target as Element).closest('a') || go('servidor', `${server.id}/agenda/${one.id}`)}>
        <td><a href={to(server.id, one.id)}>{one.name}</a></td><td>{said(one, one.once)}</td><td data-name="Próxima">{one.next ? near(one.next) : <span className="faint">Nenhuma</span>}</td><td data-name="Última" className={one.error ? 'bad' : ''}>{one.last ? moment(one.last) : <span className="faint">Nunca</span>}</td><td><Standing schedule={one}/></td>
        <td className="act"><ChevronRight size={18} className="faint" aria-hidden/></td></tr>)}</tbody></table></section>}
    {adding && <Form server={server} close={() => add(false)}/>}
  </>
}

const near = (at: number) => `${day(at)}, às ${clock(at)}`
const Back = ({server}: {server: string}) => <a className="button quiet back-to" href={to(server)}><ArrowLeft size={18} aria-hidden/>Agenda</a>
const Standing = ({schedule: {active, running}}: {schedule: Schedule}) => <Tag className={running ? 'busy' : active ? 'on' : ''}>{running ? 'Acontecendo' : active ? 'Ativo' : 'Pausado'}</Tag>

/** A schedule: when it happens, what it does in each step, and the buttons. */
function Opened({server, schedule}: {server: Server, schedule: Schedule}) {
  const {id, name, next, last, active, error, running, tasks} = schedule, when = said(schedule, schedule.once), raw = when === cronText(schedule), [open, setOpen] = useState<'edit' | number>(), [busy, setBusy] = useState(false)
  async function act(action: () => Promise<unknown>, done: string) {
    setBusy(true)
    const good = await attempt(action, done)
    setBusy(false)
    return good
  }
  const change = (next: Task[], done: string) => act(() => save(server.id, {...schedule, tasks: next}), done)
  async function wipe() {
    if (await ask('Apagar este agendamento?', `“${name}” não acontece mais.`, 'Apagar') && await act(async () => put(['agenda', {server: server.id}], await api('dropagenda', {id, name, server: server.id})), 'Agendamento apagado.')) go('servidor', server.id + '/agenda')
  }
  async function run() {
    const stops = tasks.find(task => task.action === 'RESTART' || task.action === 'STOP')
    if (await ask('Rodar agora?', stops ? 'Quem estiver jogando sai.' : 'As tarefas acontecem agora, na ordem. A próxima vez não muda.', 'Rodar agora', !!stops)) await act(async () => put(['agenda', {server: server.id}], await api('runagenda', {id, name, server: server.id})), 'Começou.')
  }
  return <><Back server={server.id}/>
    <header className="schedule-head"><div><h1>{name}<Standing schedule={schedule}/></h1><p>{!raw && <b>{when}</b>}<span>Próxima vez: {next ? near(next) : active ? 'nenhuma' : 'nenhuma, está pausado'}</span><span>Última vez: {last ? moment(last) : 'nunca'}</span></p></div>
      <div className="aside"><Button icon={Pencil} disabled={busy} onClick={() => setOpen('edit')}>Editar</Button><Button look="main" icon={Plus} disabled={busy || tasks.length >= MOST_TASKS} onClick={() => setOpen(tasks.length)}>Nova tarefa</Button></div></header>
    {error && <p className="note bad">Da última vez: {error}</p>}
    {raw && <dl className="cron" title={cronText(schedule)}>{([['Minuto', schedule.minute], ['Hora', schedule.hour], ['Dia do mês', schedule.day], ['Mês', schedule.month], ['Dia da semana', schedule.week]] as const).map(([what, value]) => <div key={what}><dt>{what}</dt><dd>{value === '*' ? what === 'Hora' ? 'Todas' : 'Todos' : value}</dd></div>)}</dl>}
    <Block title="Tarefas" note={tasks.length > 1 && 'uma depois da outra, até a primeira que falhar'} flush><ol className="rows">{tasks.map((task, i) => {
      const {name, icon: Icon} = ACTIONS[task.action]
      return <li key={i} className="line"><Icon size={18} className="faint" aria-hidden/><span className="grow"><b>{name}</b>{task.text && <code>{task.text}</code>}</span>{task.pause > 0 && <Tag>espera {task.pause} s</Tag>}
        <Button look="quiet" icon={Pencil} title="Mudar a tarefa" disabled={busy} onClick={() => setOpen(i)}/><Button look="quiet" icon={Trash2} title={tasks.length === 1 ? 'A única tarefa não sai: apague o agendamento' : 'Tirar a tarefa'} disabled={busy || tasks.length === 1} onClick={async () => { if (await ask('Tirar esta tarefa?', `“${name}” sai deste agendamento.`, 'Tirar')) await change(tasks.filter((_, at) => at !== i), 'Tarefa tirada.') }}/></li>
    })}</ol></Block>
    <footer className="schedule-foot"><Button look="risky" icon={Trash2} disabled={busy} onClick={wipe}>Apagar o agendamento</Button><Button icon={Play} disabled={busy || running} onClick={run}>Rodar agora</Button></footer>
    {open === 'edit' && <Form server={server} schedule={schedule} close={() => setOpen(undefined)}/>}
    {typeof open === 'number' && <TaskForm first={open === 0} task={tasks[open]} busy={busy} close={() => setOpen(undefined)} send={task => change(open < tasks.length ? tasks.map((one, i) => i === open ? task : one) : [...tasks, task], open < tasks.length ? 'Tarefa mudada.' : 'Tarefa nova.')}/>}
  </>
}

const BLANK: Task = {action: 'COMMAND', text: '', pause: 0}
const isReady = (task: Task) => task.action !== 'COMMAND' || !!task.text.trim()

/** The name and the time. A new one is already born with its first task. */
function Form({server, schedule, close}: {server: Server, schedule?: Schedule, close: () => void}) {
  const simple = schedule ? fromCron(schedule, schedule.once) : undefined
  const [name, setName] = useState(schedule?.name || ''), [plan, setPlan] = useState<Simple>(simple || {often: 'week', days: EVERY, date: dayOf(Date.now()), hour: ''}), [raw, setRaw] = useState(!!schedule && !simple)
  const [cron, setCron] = useState(schedule ? {minute: schedule.minute, hour: schedule.hour, day: schedule.day, month: schedule.month, week: schedule.week} : {minute: '0', hour: '5', day: '*', month: '*', week: '*'})
  const [active, setActive] = useState(schedule?.active ?? true), [online, setOnline] = useState(schedule?.online ?? true), [once, setOnce] = useState(schedule?.once ?? false), [task, setTask] = useState(BLANK), [busy, setBusy] = useState(false)
  const {often, days, date, hour} = plan, set = (part: Partial<Simple>) => setPlan({...plan, ...part})
  async function send(event: FormEvent) {
    event.preventDefault()
    const when = raw ? cron : toCron(plan)
    if (!when) return tell('Escolha o dia e a hora.')
    setBusy(true)
    let saved = 0
    if (await attempt(async () => { saved = await save(server.id, {...schedule && {id: schedule.id}, name: name.trim(), ...when, active, once: raw ? once : often === 'once', online, tasks: schedule?.tasks || [task]}) }, schedule ? 'Agendamento mudado.' : 'Entrou na agenda.')) {
      close()
      go('servidor', `${server.id}/agenda/${saved}`)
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
  return <Modal title={schedule ? 'Editar o agendamento' : 'Novo agendamento'} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button type="submit" form="marking" look="main" disabled={busy || !schedule && !isReady(task)}>{schedule ? 'Salvar' : 'Criar'}</Button></>}><form id="marking" className="stack" onSubmit={send}>
    <Field label="Nome"><Input required maxLength={60} autoFocus={!schedule} placeholder="Backup da madrugada" value={name} onChange={event => setName(event.target.value)}/></Field>
    <Choices label="Como marcar" options={[[false, 'Dia e hora'], [true, 'Cron']]} value={raw} change={switchTo}/>
    {raw ? <><div className="cron-fields">{([['minute', 'Minuto'], ['hour', 'Hora'], ['day', 'Dia do mês'], ['month', 'Mês'], ['week', 'Dia da semana']] as const).map(([key, label]) => <Field key={key} label={label}><Input required autoComplete="off" spellCheck={false} pattern="[0-9*,\/\-]{1,40}" title="*, um número, 1-5, 1,3 ou */10" value={cron[key]} onChange={event => setCron({...cron, [key]: event.target.value.replace(/\s/g, '')})}/></Field>)}</div>
      <p className="faint">* é sempre, */10 é de 10 em 10, 1-5 é de 1 a 5, e 1,3 é só esses. Na semana, domingo é 0.</p><Toggle name="Só uma vez" on={once} change={() => setOnce(!once)}>Desliga depois de acontecer.</Toggle></>
      : <><Choices label="Quantas vezes" options={[['week', 'Toda semana'], ['once', 'Uma vez']]} value={often} change={often => set({often})}/>
        <div className="timing">{often === 'week' ? <div className="weekdays" role="group" aria-label="Dias">{DAYS.map((name, i) => <button key={name} type="button" aria-pressed={!!(days >> i & 1)} onClick={() => days !== 1 << i && set({days: days ^ 1 << i})}>{name}</button>)}</div>
          : <Field label="Dia"><Input type="date" required min={dayOf(Date.now())} value={date} onChange={event => set({date: event.target.value})}/></Field>}
          <Field label="Hora"><Input type="time" required value={hour} onChange={event => set({hour: event.target.value})}/></Field></div></>}
    {!schedule && <TaskFields first task={task} change={setTask}/>}
    <Toggle name="Só com o servidor no ar" on={online} change={() => setOnline(!online)}>Com ele desligado, espera a próxima vez.</Toggle>
    {schedule && <Toggle name="Ativo" on={active} change={() => setActive(!active)}>Pausado, ele fica guardado e não acontece.</Toggle>}
  </form></Modal>
}

function TaskForm({first, task, busy, send, close}: {first: boolean, task?: Task, busy: boolean, send: (task: Task) => Promise<boolean>, close: () => void}) {
  const [now, change] = useState(task || BLANK)
  return <Modal title={task ? 'Mudar a tarefa' : 'Nova tarefa'} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button type="submit" form="tasking" look="main" disabled={busy || !isReady(now)}>{task ? 'Salvar' : 'Criar'}</Button></>}>
    <form id="tasking" className="stack" onSubmit={async event => { event.preventDefault(); if (await send(now)) close() }}><TaskFields first={first} task={now} change={change}/></form></Modal>
}

/** What happens, the text if it has one, and how long it waits. The first one has nothing to wait for. */
function TaskFields({first, task: {action, text, pause}, change}: {first: boolean, task: Task, change: (task: Task) => void}) {
  return <>
    <Field label="O que acontece" hint={ACTIONS[action].about}><Select options={OPTIONS} value={action} change={next => change({action: next, text: '', pause})}/></Field>
    {action === 'COMMAND' ? <Field label="Comando"><Input required maxLength={1000} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="say Oi" value={text} onChange={event => change({action, text: event.target.value, pause})}/></Field>
      : hasText(action) && <Field label="Nome do backup" hint="Pode ficar vazio."><Input maxLength={60} autoComplete="off" placeholder="Da madrugada" value={text} onChange={event => change({action, text: event.target.value, pause})}/></Field>}
    {!first && <Field label="Esperar antes, em segundos" hint="Conta do fim da tarefa de cima."><Input type="number" required min={0} max={LONGEST_PAUSE} value={pause} onChange={event => change({action, text, pause: event.target.valueAsNumber || 0})}/></Field>}
  </>
}
