// As peças que todas as páginas usam.
import {Check, CircleAlert, Ellipsis, Eye, EyeOff, LoaderCircle, Save, Search, X, type LucideIcon} from 'lucide-react'
import {useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ComponentProps, type FormEvent, type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {store} from '../store'
import {ago} from '../words'
import {useServers, type Mood} from '../state'
import {useOutside} from './outside'
import './ui.css'

type Look = 'main' | 'go' | 'danger' | 'quiet' | 'risky'
interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: Look
  icon?: LucideIcon
  small?: boolean
}

/** Só com o ícone, o `title` é o nome dele. */
export function Button({look, icon: Icon, small, children, className = '', ...props}: ButtonProps) {
  const names = ['button', look, small && 'small', !children && 'icon', className].filter(Boolean).join(' ')
  const tip = children ? {} : {title: undefined, 'aria-label': props.title, 'data-tip': props.title}
  return <button type="button" {...props} {...tip} className={names}>{Icon && <Icon size={small ? 16 : 18} aria-hidden />}{children}</button>
}

/** O que se faz de vez em quando com uma coisa, atrás de um botão com três pontos. */
export function More({title = 'Mais', children}: {title?: string, children: ReactNode}) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null)
  useOutside(box, open, () => setOpen(false))
  return <div className="more-menu" ref={box}><Button look="quiet" icon={Ellipsis} title={title} aria-expanded={open} onClick={() => setOpen(!open)}/>{open && <div className="drop" onClick={() => setOpen(false)}>{children}</div>}</div>
}

/** O começo de uma página. @param about uma frase, só quando o nome não basta */
export const Heading = ({title, about, children}: {title: ReactNode, about?: ReactNode, children?: ReactNode}) =>
  <header className="heading"><h1>{title}</h1>{children && <div className="aside">{children}</div>}{about && <p>{about}</p>}</header>

/** Um assunto da página: o nome e o que há nele. @param flush começa por um traço, como uma lista ou tabela */
export const Block = ({title, note, aside, foot, flush, children, className = ''}: {title: ReactNode, note?: ReactNode, aside?: ReactNode, foot?: ReactNode, flush?: boolean, children: ReactNode, className?: string}) =>
  <section className={'block ' + className}><header><h2>{title}</h2>{note !== undefined && <small>{note}</small>}{aside && <div className="aside">{aside}</div>}</header><div className={'in' + (flush ? ' flush' : '')}>{children}</div>{foot && <footer>{foot}</footer>}</section>

export const Field = ({label, hint, children, className = ''}: {label: string, hint?: string, children: ReactNode, className?: string}) =>
  <label className={'field ' + className}>{label}{children}{hint && <small>{hint}</small>}</label>

export const Input = ({className = '', ...props}: ComponentProps<'input'>) => <input {...props} data-first={props.autoFocus || undefined} className={'input ' + className}/>

export function Password(props: ComponentProps<'input'>) {
  const [shown, show] = useState(false)
  return <span className="password"><Input {...props} type={shown ? 'text' : 'password'}/>
    <Button look="quiet" icon={shown ? EyeOff : Eye} title={shown ? 'Esconder a senha' : 'Mostrar a senha'} onClick={() => show(!shown)}/></span>
}

export function Select<K extends string>({options, value, change, ...props}: {options: readonly (readonly [K, string])[], value: K, change: (value: K) => void} & Omit<ComponentProps<'select'>, 'value'>) {
  return <select {...props} className="select" value={value} onChange={event => change(event.target.value as K)}>{options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select>
}

/** Avisa quando se para de digitar. */
export function SearchBox({label, value, find, ...props}: {label: string, value: string, find: (text: string) => void} & Omit<ComponentProps<'input'>, 'value'>) {
  const [text, setText] = useState(value), wait = useRef(0), input = useRef<HTMLInputElement>(null)
  useEffect(() => () => clearTimeout(wait.current), [])
  const type = (next: string, at: number) => {
    setText(next)
    clearTimeout(wait.current)
    wait.current = window.setTimeout(() => find(next.trim()), at)
  }
  const wipe = () => {
    type('', 0)
    input.current?.focus()
  }
  return <span className="search"><Search size={17} aria-hidden/>
    <Input {...props} ref={input} type="search" placeholder={label} aria-label={label} autoCapitalize="none" autoComplete="off" spellCheck={false} value={text} onChange={event => type(event.target.value, 200)}
      onKeyDown={event => {
        if (event.key === 'Escape' && text) wipe()
        else props.onKeyDown?.(event)
      }}/>
    {text && <Button look="quiet" icon={X} title="Limpar a busca" onClick={wipe}/>}</span>
}

export const Switch = ({label, on, change, disabled}: {label: string, on: boolean, change: () => void, disabled?: boolean}) =>
  <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={change}/>

/** Uma linha de ajuste: o nome, o que ele quer dizer agora e onde se muda. */
export const Setting = ({name, about, children, className = ''}: {name: ReactNode, about?: ReactNode, children?: ReactNode, className?: string}) =>
  <div className={'setting ' + className}><div><h3>{name}</h3>{about && <p>{about}</p>}</div>{children}</div>

/** Algo que se liga e desliga, com o que isso quer dizer. */
export const Toggle = ({name, children, ...props}: {name: string, children: ReactNode} & Omit<ComponentProps<typeof Switch>, 'label'>) =>
  <Setting name={name} about={children}><Switch label={name} {...props}/></Setting>

/** Uma escolha entre poucas, todas à vista. */
export const Choices = <K extends string | boolean>({label, options, value, change, disabled}: {label: string, options: readonly (readonly [K, ReactNode])[], value: K, change: (value: K) => void, disabled?: boolean}) =>
  <div className="choices" role="group" aria-label={label}>{options.map(([key, name]) => <button key={String(key)} type="button" data-key={key} aria-pressed={key === value} disabled={disabled} onClick={() => key === value || change(key)}>{name}</button>)}</div>

/** O que se mudou na página e ainda não vale. */
export const Pending = ({busy, drop, save, children = 'As mudanças ainda não foram salvas.'}: {busy: boolean, drop: () => void, save: () => void, children?: ReactNode}) =>
  <div className="pending"><p>{children}</p><Button small disabled={busy} onClick={drop}>Descartar</Button><Button small look="main" icon={Save} disabled={busy} onClick={save}>Salvar</Button></div>

export const Dot = ({mood}: {mood: Mood}) => <span className={'dot ' + mood} aria-hidden/>
export const Tag = ({children, className = ''}: {children: ReactNode, className?: string}) => <span className={'tag ' + className}>{children}</span>
export const Loading = () => <div className="loading" role="status" aria-label="Carregando"><LoaderCircle size={24}/></div>
export const Empty = ({icon: Icon, children}: {icon?: LucideIcon, children: ReactNode}) => <div className="empty">{Icon && <Icon size={30} strokeWidth={1.5} aria-hidden/>}<p>{children}</p></div>

/** O que a página mostra quando nada chegou ainda e algo falhou. */
export function Failed({children}: {children: ReactNode}) {
  const {lost} = useServers() //o aviso em cima da página já diz o que houve
  return <Empty icon={CircleAlert}>{lost ? 'Esta página volta com o daemon.' : children}<small>O painel tenta de novo sozinho.</small></Empty>
}

/** Há quanto tempo, que anda sozinho. */
export function Since({at}: {at: number}) {
  const [, tick] = useState(0)
  useEffect(() => {
    const clock = setInterval(() => document.hidden || tick(now => now + 1), 20_000)
    return () => clearInterval(clock)
  }, [])
  return <time dateTime={new Date(at).toISOString()}>{ago(at)}</time>
}

const WIDE = matchMedia('(min-width: 761px)')
export const isWide = () => WIDE.matches

/** Uns campos com um botão no fim. `send` recebe os valores, e o erro dele aparece em cima do botão. */
export function Sheet<K extends string>({text, verb, send, children}: {text?: string, verb: string, send: (values: Record<K, string>, form: HTMLFormElement) => Promise<unknown>, children: ReactNode}) {
  const [failed, setFailed] = useState(''), [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    setFailed('')
    try {
      await send(Object.fromEntries(new FormData(form)) as Record<K, string>, form)
    } catch (e) {
      setFailed((e as Error).message)
      const code = form.querySelector<HTMLInputElement>('.code')
      if (code) {
        code.value = ''
        code.focus()
      }
    }
    setBusy(false)
  }
  return <form className="sheet" onSubmit={submit}>{text && <p className="soft">{text}</p>}{children}{failed && <p className="bad" role="alert">{failed}</p>}<Button type="submit" look="main" disabled={busy}>{verb}</Button></form>
}

// ---- janelas

/** As janelas abertas, da primeira à de cima. Os avisos se desenham na de cima, senão ficariam atrás dela. */
const layers = store<HTMLDialogElement[]>([])

/** Uma janela por cima da página, para mexer em uma coisa só. Fecha no X, no Esc e ao clicar fora. @param foot os botões, sempre à vista @param acts os do que está aberto, ao lado do nome */
export function Modal({title, about, acts, wide, close, foot, children, className = ''}: {title: ReactNode, about?: ReactNode, acts?: ReactNode, wide?: boolean, close: () => void, foot?: ReactNode, children: ReactNode, className?: string}) {
  const box = useRef<HTMLDialogElement>(null), name = useId(), outside = useRef(false)
  useEffect(() => {
    const own = box.current!
    own.showModal()
    ;(own.querySelector<HTMLElement>('[data-first]') || own).focus() //e não o X, que vem primeiro: antes de abrir, nada nela recebe o foco
    layers.set([...layers.get().filter(one => one !== own), own])
    return () => layers.set(layers.get().filter(one => one !== own))
  }, [])
  //soltar o mouse fora depois de selecionar um texto dentro não fecha
  return <dialog ref={box} tabIndex={-1} className={['dialog modal', wide && 'wide', className].filter(Boolean).join(' ')} aria-labelledby={name} onPointerDown={event => { outside.current = event.target === box.current }} onClick={event => event.target === box.current && outside.current && box.current?.close()} onClose={event => event.target === box.current && close()}>
    <header><div><h2 id={name}>{title}</h2>{about && <p>{about}</p>}</div>{acts && <div className="acts">{acts}</div>}<Button icon={X} title="Fechar" onClick={() => box.current?.close()}/></header>
    <div className="body">{children}</div>{foot && <footer>{foot}</footer>}</dialog>
}

// ---- avisos e perguntas: chamados de qualquer lugar, desenhados uma vez só por <Overlays>

interface Notice { text: string, good?: boolean, waiting?: boolean }
interface Question { id: number, title: string, text: string, verb: string, danger: boolean, word?: string, answer: (yes: boolean) => void }

const notice = store<Notice | null>(null), question = store<Question | null>(null)
let hiding = 0, asked = 0

/** Um aviso por cima da página. Um erro fica até ser fechado. */
export function tell(text: string, good = false) {
  clearTimeout(hiding)
  notice.set(text ? {text, good} : null)
  if (good) hiding = window.setTimeout(() => notice.set(null), 4000)
}

/** O que está sendo feito, até o próximo aviso. */
export function tellWaiting(text: string) {
  clearTimeout(hiding)
  notice.set({text, waiting: true})
}

/** Pergunta antes de fazer. O botão só é vermelho quando algo se perde. @param word o que se digita para confirmar, só para o que mexe com tudo */
export const ask = (title: string, text: string, verb: string, danger = true, word?: string) =>
  new Promise<boolean>(answer => question.set({id: ++asked, title, text, verb, danger, word, answer}))

/** Faz algo e mostra o erro, se houver. Responde se deu certo. */
export async function attempt(action: () => Promise<unknown>, done = '') {
  try {
    await action()
    tell(done, true)
    return true
  } catch (e) {
    tell((e as Error).message)
    return false
  }
}

export async function copy(text: string, done = 'Copiado.') {
  try {
    await navigator.clipboard.writeText(text)
    tell(done, true)
  } catch {
    tell('O navegador não deixou copiar. Selecione o texto e copie.')
  }
}

export function Overlays() {
  const now = notice.use(), one = question.use(), top = layers.use().at(-1), Icon = now?.waiting ? LoaderCircle : now?.good ? Check : CircleAlert
  return <>
    {createPortal(<div className="toasts" role="status">{now && <div className={'toast' + (now.waiting ? ' waiting' : now.good ? ' good' : '')}><Icon size={18} aria-hidden/>{now.text}{!now.waiting && <Button small look="quiet" icon={X} title="Fechar o aviso" onClick={() => tell('')}/>}</div>}</div>, top || document.body)}
    {one && <Confirm key={one.id} {...one}/>}
    <Tip/>
  </>
}

/** O nome do que está embaixo do mouse ou do foco, para tudo o que tem `data-tip`. Fica por cima até das janelas. */
function Tip() {
  const [at, set] = useState<{text: string, x: number, y: number, under: boolean}>(), pill = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const find = (event: Event) => {
      const one = event.target instanceof Element && (event.type !== 'focusin' || event.target.matches(':focus-visible')) ? event.target.closest<HTMLElement>('[data-tip]') : null
      if (!one) return set(undefined)
      const {left, width, top, bottom} = one.getBoundingClientRect(), under = top < 60
      set({text: one.dataset.tip!, x: left + width / 2, y: under ? bottom + 8 : top - 8, under})
    }
    const hide = () => set(undefined), mouse = matchMedia('(hover: hover)').matches
    if (mouse) addEventListener('pointerover', find)
    addEventListener('focusin', find)
    addEventListener('pointerdown', hide)
    addEventListener('scroll', hide, true)
    return () => {
      removeEventListener('pointerover', find)
      removeEventListener('focusin', find)
      removeEventListener('pointerdown', hide)
      removeEventListener('scroll', hide, true)
    }
  }, [])
  useLayoutEffect(() => {
    const own = pill.current
    if (!own || !at) return
    own.showPopover()
    const half = own.offsetWidth / 2 + 8 //perto da borda, a pílula anda para dentro
    own.style.left = Math.max(half, Math.min(document.documentElement.clientWidth - half, at.x)) + 'px'
  }, [at])
  return at && <div key={at.text + at.x} ref={pill} popover="manual" className={'tip' + (at.under ? ' under' : '')} aria-hidden style={{left: at.x, top: at.y}}>{at.text}</div>
}

function Confirm({id, title, text, verb, danger, word, answer}: Question) {
  const dialog = useRef<HTMLDialogElement>(null), [typed, type] = useState(''), wrong = !!word && typed.trim().toLowerCase() !== word.trim().toLowerCase()
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className="dialog" aria-labelledby="question" onClick={event => event.target === dialog.current && dialog.current?.close('')} onClose={event => {
    if (question.get()?.id === id) question.set(null) //outra pergunta pode já estar no lugar
    answer(event.currentTarget.returnValue === 'yes')
  }}><form method="dialog"><h2 id="question">{title}</h2><p>{text}</p>{word && <label className="field"><span>Digite <b>{word}</b> para confirmar</span><Input autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} value={typed} onChange={event => type(event.target.value)}/></label>}
    <div className="buttons"><button className="button" value="no" autoFocus={!word}>Cancelar</button><button className={'button ' + (danger ? 'danger' : 'main')} value="yes" disabled={wrong}>{verb}</button></div></form></dialog>
}
