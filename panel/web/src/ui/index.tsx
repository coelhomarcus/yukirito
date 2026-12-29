// The pieces that all the pages use.
import {ArrowLeft, Check, CircleAlert, Ellipsis, Eye, EyeOff, LoaderCircle, Save, Search, X, type LucideIcon} from 'lucide-react'
import {useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ComponentProps, type FormEvent, type MouseEvent, type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {Link} from 'react-router'
import {store} from '../store'
import {ago} from '../words'
import {useServers, type Mood} from '../state'
import {buttonLook, cx, DIVIDED, FIELD, MENU, PENDING, SURFACE, WINDOW, type Look} from './looks'
import {useOutside} from './outside'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: Look
  icon?: LucideIcon
  small?: boolean
}

/** With only the icon, `title` is its name. */
export function Button({look, icon: Icon, small, children, className, ...props}: ButtonProps) {
  const tip = children ? {} : {title: undefined, 'aria-label': props.title, 'data-tip': props.title}
  return <button type="button" {...props} {...tip} className={cx(buttonLook({look, small, icon: !children}), className)}>{Icon && <Icon size={small ? 16 : 18} aria-hidden />}{children}</button>
}

/** What is done now and then with a thing, behind a button with three dots. */
export function More({title = 'Mais', className = 'relative', children}: {title?: string, className?: string, children: ReactNode}) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null)
  useOutside(box, open, () => setOpen(false))
  return <div className={cx('inline-block text-left', className)} ref={box} data-open={open || undefined}><Button look="quiet" icon={Ellipsis} title={title} aria-expanded={open} onClick={() => setOpen(!open)}/>{open && <div className={cx(MENU, 'absolute top-[calc(100%+8px)] right-0 z-8 w-max max-w-[calc(100vw-24px)] min-w-50 origin-[calc(100%-20px)_0]')} onClick={() => setOpen(false)}>{children}</div>}</div>
}

/** The same menu, where the mouse is or next to what opened it. It stays above everything, even inside something that scrolls. */
export function MenuAt({x, y, close, children}: {x: number, y: number, close: () => void, children: ReactNode}) {
  const box = useRef<HTMLDivElement>(null), latest = useRef(close)
  latest.current = close
  useOutside(box, true, close)
  useLayoutEffect(() => {
    const own = box.current!, before = document.activeElement
    own.showPopover()
    //close to an edge, it moves inwards
    own.style.left = Math.max(8, Math.min(x, document.documentElement.clientWidth - own.offsetWidth - 8)) + 'px'
    own.style.top = Math.max(8, Math.min(y, innerHeight - own.offsetHeight - 8)) + 'px'
    own.focus({preventScroll: true})
    const leave = () => latest.current()
    addEventListener('scroll', leave, true)
    addEventListener('resize', leave)
    return () => {
      removeEventListener('scroll', leave, true)
      removeEventListener('resize', leave)
      if (own.contains(document.activeElement) && before instanceof HTMLElement) before.focus({preventScroll: true})
    }
  }, [x, y])
  return <div ref={box} popover="manual" tabIndex={-1} className={cx(MENU, 'fixed inset-auto m-0 max-h-[calc(100dvh-16px)] w-max max-w-[calc(100vw-16px)] min-w-50 overflow-y-auto text-ink outline-none')} onClick={close}>{children}</div>
}

const CHOICE = 'flex min-h-10.5 w-full items-center gap-3 rounded-field px-3.5 py-2 text-left font-medium transition-colors hover:bg-raised focus-visible:bg-raised disabled:cursor-default disabled:opacity-45 [&>svg]:text-faint hover:[&>svg]:text-ink'
/** One of the things in <More>. @param bad if it erases something @param href for a download */
export const Choice = ({icon: Icon, bad, href, children, ...props}: {icon: LucideIcon, bad?: boolean, href?: string} & ButtonHTMLAttributes<HTMLButtonElement>) => href
  ? <a className={CHOICE} href={href} download><Icon size={17} aria-hidden/>{children}</a> : <button type="button" {...props} className={cx(CHOICE, bad && 'text-red')}><Icon size={17} aria-hidden/>{children}</button>

/** The start of a page. @param about a phrase, only when the name isn't enough @param part when it is a tab of a server, whose name is already the title of the page */
export const Heading = ({title, about, part, children}: {title: ReactNode, about?: ReactNode, part?: boolean, children?: ReactNode}) =>
  <header className="mb-5.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 max-md:mb-4">{/* the name has the height of a button, and stays in the same place with or without one next to it */}{part ? <h2 className="min-h-10 content-center text-xl tracking-title wrap-anywhere">{title}</h2> : <h1 className="min-h-10 content-center wrap-anywhere">{title}</h1>}
    {children && <div className={cx('ml-auto flex flex-wrap items-center gap-2.5 max-md:has-[button+button]:w-full max-md:has-[button+button]:*:flex-1', !!about && 'max-md:order-2 max-md:mt-1.5 max-md:w-full max-md:*:flex-1')}>{children}</div>}{about && <p className="order-1 shrink-0 grow basis-full pr-[max(0px,100%-75ch)] text-pretty text-soft">{about}</p>}</header>

/** Leads to the page above this one. */
export const Back = ({to, children}: {to: string, children: ReactNode}) => <Link className={cx(buttonLook({look: 'quiet'}), '-mt-2 mb-2.5 -ml-4.5 w-fit')} to={to}><ArrowLeft size={18} aria-hidden/>{children}</Link>

/** A subject of the page: its name and what there is in it. @param flush starts with a line, like a list or a table */
export const Block = ({title, note, aside, flush, children, className}: {title: ReactNode, note?: ReactNode, aside?: ReactNode, flush?: boolean, children: ReactNode, className?: string}) =>
  <section className={cx(SURFACE, className)}><header className="mb-2 flex min-h-[38px] flex-wrap items-center gap-x-2.5 gap-y-1"><h2 className="min-w-0">{title}</h2>{note !== undefined && <small className="text-md text-faint">{note}</small>}{aside && <div className="ml-auto flex flex-wrap items-center gap-2">{aside}</div>}</header>
    <div className={cx(flush && 'border-t border-line')}>{children}</div></section>

/** @param group when what is in it isn't a single field, so clicking the name can't lead to it */
export function Field({label, hint, group, children, className}: {label: string, hint?: ReactNode, group?: boolean, children: ReactNode, className?: string}) {
  const Tag = group ? 'div' : 'label'
  return <Tag className={cx('flex min-w-0 flex-col gap-2 font-medium text-ink', className)}>{group ? <span>{label}</span> : label}{children}{hint && <Hint>{hint}</Hint>}</Tag>
}
export const Hint = ({bad, children}: {bad?: boolean, children: ReactNode}) => <small className={cx('text-md font-normal', bad ? 'text-red' : 'text-faint')} role={bad ? 'alert' : undefined}>{children}</small>

/** @param shape for when it has another size or corner */
export const Input = ({shape = 'h-11 w-full rounded-field px-4', className, ...props}: {shape?: string} & ComponentProps<'input'>) => <input {...props} data-first={props.autoFocus || undefined} className={cx(FIELD, shape, className)}/>

export function Password(props: ComponentProps<'input'>) {
  const [shown, show] = useState(false)
  return <span className="relative"><Input {...props} shape="h-11 w-full rounded-field pr-12 pl-4" type={shown ? 'text' : 'password'}/>
    <Button className="absolute top-1 right-1 min-h-9! w-9!" look="quiet" icon={shown ? EyeOff : Eye} title={shown ? 'Esconder a senha' : 'Mostrar a senha'} onClick={() => show(!shown)}/></span>
}

export function Select<K extends string>({options, value, change, className = 'h-11 w-full', ...props}: {options: readonly (readonly [K, string])[], value: K, change: (value: K) => void} & Omit<ComponentProps<'select'>, 'value'>) {
  return <select {...props} className={cx('select cursor-pointer rounded-field pr-3 pl-4 whitespace-nowrap open:bg-page open:outline-ink max-md:min-h-11', FIELD, className)} value={value} onChange={event => change(event.target.value as K)}>{options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select>
}

/** Tells when the typing stops. */
export function SearchBox({label, value, find, className = 'w-full', small, large, ...props}: {label: string, small?: boolean, large?: boolean, value: string, find: (text: string) => void} & Omit<ComponentProps<'input'>, 'value'>) {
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
  return <span className={cx('relative block', className)}><Search className="pointer-events-none absolute top-1/2 left-[15px] z-1 -translate-y-1/2 text-faint" size={17} aria-hidden/>
    <Input {...props} ref={input} shape={cx('w-full rounded-full px-10 max-md:min-h-11 [&::-webkit-search-cancel-button]:hidden', small ? 'h-9 text-md' : large ? 'h-12 text-lg' : 'h-10')} type="search" placeholder={label} aria-label={label} autoCapitalize="none" autoComplete="off" spellCheck={false} value={text} onChange={event => type(event.target.value, 200)}
      onKeyDown={event => {
        if (event.key === 'Escape' && text) wipe()
        else props.onKeyDown?.(event)
      }}/>
    {text && <Button className="absolute! top-1/2 right-1.5 min-h-7! w-7! -translate-y-1/2" look="quiet" icon={X} title="Limpar a busca" onClick={wipe}/>}</span>
}

export const Switch = ({label, on, change, disabled}: {label: string, on: boolean, change: () => void, disabled?: boolean}) =>
  <button type="button" role="switch" className="h-7 w-12 flex-none rounded-full bg-lit p-[3px] transition-colors duration-200 before:block before:size-5.5 before:rounded-full before:bg-white before:transition-[translate,width] before:duration-250 before:ease-soft not-disabled:active:before:w-[27px] disabled:cursor-default disabled:opacity-50 aria-checked:bg-[#16a05d] aria-checked:before:translate-x-5 aria-checked:not-disabled:active:before:translate-x-[15px]" aria-checked={on} aria-label={label} disabled={disabled} onClick={change}/>

/** Something that is turned on and off, with what that means now. @param boxed with a background of its own, for a window */
export const Toggle = ({name, boxed, children, ...props}: {name: string, boxed?: boolean, children: ReactNode} & Omit<ComponentProps<typeof Switch>, 'label'>) =>
  <div className={cx('flex min-h-18 items-center gap-x-5 gap-y-3 max-md:flex-wrap', boxed ? 'rounded-[20px] bg-raised px-4.5 py-3' : DIVIDED + ' py-3.5 last:-mb-2.5')}><div className="min-w-0 flex-1 max-md:basis-3/5"><h3 className="text-ink">{name}</h3><p className={cx('mt-px max-w-[70ch] text-md', boxed ? 'text-soft' : 'text-faint')}>{children}</p></div><Switch label={name} {...props}/></div>

/** A choice among a few, all in sight. */
export const Choices = <K extends string | boolean>({label, options, value, change, disabled}: {label: string, options: readonly (readonly [K, ReactNode])[], value: K, change: (value: K) => void, disabled?: boolean}) =>
  <div className="flex w-fit max-w-full gap-0.5 rounded-[20px] bg-raised p-1 in-[dialog]:flex-wrap max-md:flex-wrap" role="group" aria-label={label}>{options.map(([key, name]) => <button key={String(key)} type="button"
    className="flex h-8 items-center justify-center gap-1.5 rounded-full px-3.5 text-md font-medium whitespace-nowrap text-soft transition not-disabled:hover:text-ink focus-visible:-outline-offset-2 not-disabled:active:scale-96 disabled:cursor-default aria-pressed:bg-picked aria-pressed:text-white max-md:min-h-11" data-key={key} aria-pressed={key === value} disabled={disabled} onClick={() => key === value || change(key)}>{name}</button>)}</div>

/** What was changed on the page and doesn't count yet. */
export const Pending = ({busy, drop, save, children = 'As mudanças ainda não foram salvas.'}: {busy: boolean, drop: () => void, save: () => void, children?: ReactNode}) =>
  <div className={PENDING} data-pending><p className="mr-3.5 max-md:mr-auto max-md:text-md max-md:leading-[1.3]">{children}</p><Button className="bg-white/8!" small disabled={busy} onClick={drop}>Descartar</Button><Button small look="main" icon={Save} disabled={busy} onClick={save}>Salvar</Button></div>

const DOTS: Record<Mood, string> = {on: 'bg-green', busy: 'bg-yellow', fail: 'bg-red', off: 'bg-[#5d5d63]'}
export const Dot = ({mood, className}: {mood: Mood, className?: string}) => <span className={cx('size-2 flex-none rounded-full', DOTS[mood], className)} aria-hidden/>
export const Tag = ({tone, children}: {tone?: 'on' | 'busy' | 'bad', children: ReactNode}) => <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-medium whitespace-nowrap', tone === 'on' ? 'bg-green/14 text-green' : tone === 'busy' ? 'bg-yellow/13 text-[#ffc93d]' : tone === 'bad' ? 'bg-red/14 text-red' : 'bg-white/8 text-soft')}>{children}</span>
export const Loading = () => <div className="grid place-items-center p-10 text-faint" role="status" aria-label="Carregando"><LoaderCircle className="animate-spin" size={24}/></div>
/** What takes the place of a list without anything. Alone in the page, it stays lower. */
export const Empty = ({icon: Icon, children}: {icon?: LucideIcon, children: ReactNode}) => <div className="grid justify-items-center gap-3 px-5 py-9 text-center text-balance text-faint [main>&]:mt-[12vh] [main>div>&]:mt-[12vh]">{Icon && <Icon size={30} strokeWidth={1.5} aria-hidden/>}<p>{children}</p></div>

const TONES = {plain: 'bg-card', bad: 'bg-red/12 text-[#ffd3d5] [&>svg]:text-red', warn: 'bg-yellow/10 text-[#ffe2ab]'}
/** A notice on top of the page. @param act what can be done about it */
export const Note = ({icon: Icon, tone = 'plain', act, turning, className = 'mb-gap', children, ...props}: {icon?: LucideIcon, tone?: keyof typeof TONES, act?: ReactNode, turning?: boolean, className?: string, children: ReactNode, role?: string}) =>
  <div {...props} className={cx('flex items-center gap-3 rounded-[20px] py-2.5 pr-2.5 pl-4.5', !!act && 'max-md:flex-wrap max-md:*:last:ml-auto', TONES[tone], className)}>{Icon && <Icon className={cx('flex-none', turning && 'animate-spin')} size={20} aria-hidden/>}<div className={cx('min-w-0 flex-1 wrap-anywhere', !!act && 'max-md:basis-40')}>{children}</div>{act}</div>

/** The icon of something, inside a circle. */
export const Glyph = ({icon: Icon, size = 20, tone, className = 'size-11'}: {icon: LucideIcon, size?: number, tone?: 'warn' | 'bad', className?: string}) =>
  <span className={cx('grid flex-none place-items-center rounded-full', tone === 'warn' ? 'bg-yellow/12 text-yellow' : tone === 'bad' ? 'bg-red/14 text-red' : 'bg-raised text-soft', className)}><Icon size={size} aria-hidden/></span>
/** The first letter of a name, for who has no picture. */
export const Letter = ({of, className = 'bg-pink-fill text-white'}: {of: string, className?: string}) => <i className={cx('grid flex-none place-items-center rounded-[28%] leading-none font-medium not-italic', className)} aria-hidden>{of.charAt(0).toUpperCase()}</i>

/** Two columns of blocks, one below the other on the phone. */
export const Halves = ({className, children}: {className?: string, children: ReactNode}) => <div className={cx('grid grid-cols-2 items-start gap-gap *:[div]:grid *:[div]:grid-cols-1 *:[div]:gap-gap max-md:grid-cols-1', className)}>{children}</div>

/** A table inside a surface. On the phone each row becomes a block, and `name` says what the number is. `act` is the button at the end of the row. */
export const Table = ({names, tall, children}: {names: string[], tall?: string, children: ReactNode}) => <table className={cx('w-full', tall)}><thead className="max-md:hidden"><tr>{names.map((name, i) => <th key={i} className="h-9 px-2.5 text-left text-md text-faint first:pl-0 last:pr-0">{name}</th>)}</tr></thead><tbody>{children}</tbody></table>
export const Row = ({open, children}: {open?: (event: MouseEvent) => void, children: ReactNode}) => <tr onClick={open} className={cx('max-md:flex max-md:flex-wrap max-md:gap-x-3.5 max-md:gap-y-0.5 max-md:border-line max-md:py-3 max-md:not-first:border-t max-md:has-[>[data-act]]:relative max-md:has-[>[data-act]]:pr-11 max-md:has-[[data-open]]:z-3', open && 'group/row cursor-pointer')}>{children}</tr>
export const Cell = ({name, act, bad, children}: {name?: string, act?: boolean, bad?: boolean, children?: ReactNode}) => <td data-act={act || undefined}
  className={cx('h-(--row,44px) border-t border-line px-2.5 transition-colors group-hover/row:bg-white/3 first:pl-0 last:pr-0 max-md:h-auto max-md:border-0 max-md:p-0 max-md:text-soft max-md:first:w-full max-md:first:font-medium max-md:first:text-ink max-md:empty:hidden', bad && 'text-red!',
    act && 'w-px text-right whitespace-nowrap max-md:absolute max-md:top-1/2 max-md:right-0 max-md:w-auto max-md:-translate-y-1/2')}>{name && <span className="hidden text-faint max-md:inline">{name} </span>}{children}</td>

/** What the page shows when nothing has arrived yet and something failed. */
export function Failed({children}: {children: ReactNode}) {
  const {lost} = useServers() //the notice on top of the page already says what happened
  return <Empty icon={CircleAlert}>{lost ? 'Esta página volta com o daemon.' : children}<small className="mt-1 block text-[13.5px]">O painel tenta de novo sozinho.</small></Empty>
}

/** How long ago, which moves by itself. */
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

/** Some fields with a button at the end. `send` gets the values, and its error shows above the button. */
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
      const code = form.querySelector<HTMLInputElement>('[name=totp]')
      if (code) {
        code.value = ''
        code.focus()
      }
    }
    setBusy(false)
  }
  return <form className="flex flex-col gap-4" onSubmit={submit}>{text && <p className="text-soft">{text}</p>}{children}{failed && <p className="text-red" role="alert">{failed}</p>}<Button className="min-h-11!" type="submit" look="main" disabled={busy}>{verb}</Button></form>
}

// ---- windows

/** The open windows, from the first to the one on top. The notices are drawn in the one on top, or they would be behind it. */
const layers = store<HTMLDialogElement[]>([])

const SIZES = {plain: 'w-[min(600px,100vw-32px)]', slim: 'w-[min(520px,100vw-32px)]', large: 'w-[min(740px,100vw-32px)]', huge: 'w-[min(1100px,100vw-32px)]'}, QUESTION = 'text-xl leading-tight tracking-title'
/** A window above the page, to change a single thing. It closes on the X, on Esc and by clicking outside. @param foot the buttons, always in sight */
export function Modal({title, about, size = 'plain', close, foot, children}: {title: ReactNode, about?: ReactNode, size?: keyof typeof SIZES, close: () => void, foot?: ReactNode, children: ReactNode}) {
  const box = useRef<HTMLDialogElement>(null), name = useId(), outside = useRef(false)
  useEffect(() => {
    const own = box.current!
    own.showModal()
    ;(own.querySelector<HTMLElement>('[data-first]') || own).focus() //and not the X, which comes first: before it opens, nothing in it takes the focus
    layers.set([...layers.get().filter(one => one !== own), own])
    return () => layers.set(layers.get().filter(one => one !== own))
  }, [])
  //letting go of the mouse outside after selecting a text inside doesn't close it
  return <dialog ref={box} tabIndex={-1} aria-labelledby={name} onPointerDown={event => { outside.current = event.target === box.current }} onClick={event => event.target === box.current && outside.current && box.current?.close()} onClose={event => event.target === box.current && close()}
    className={cx(WINDOW, SIZES[size], 'max-h-[min(860px,100dvh-48px)] flex-col overflow-hidden focus-visible:outline-none open:flex max-md:mx-0 max-md:mb-0 max-md:max-h-[calc(100dvh-40px)] max-md:w-screen max-md:max-w-none max-md:rounded-b-none max-md:open:animate-sheet')}>
    <header className="flex flex-none items-start gap-4 px-7 pt-6.5 pb-4 max-md:px-5.5 max-md:pt-4.5 max-md:pb-3"><div className="min-w-0 flex-1 pt-1 max-md:pt-2"><h2 className={cx(QUESTION, 'wrap-anywhere')} id={name}>{title}</h2>{about && <p className="mt-[3px] text-soft">{about}</p>}</div><Button className="md:min-h-9! md:w-9!" icon={X} title="Fechar" onClick={() => box.current?.close()}/></header>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-7 pt-1 pb-7 text-soft max-md:px-5.5 max-md:pb-5.5">{children}</div>
    {foot && <footer className="flex flex-none items-center justify-end gap-2 px-7 pb-7 max-md:flex-wrap max-md:px-5.5 max-md:pb-[calc(18px+env(safe-area-inset-bottom))] *:[button]:max-md:flex-1">{foot}</footer>}</dialog>
}

// ---- notices and questions: called from anywhere, drawn only once by <Overlays>

interface Notice { text: string, good?: boolean, waiting?: boolean }
interface Question { id: number, title: string, text: string, verb: string, danger: boolean, word?: string, answer: (yes: boolean) => void }

const notice = store<Notice | null>(null), question = store<Question | null>(null)
let hiding = 0, asked = 0

/** A notice above the page. An error stays until it is closed. */
export function tell(text: string, good = false) {
  clearTimeout(hiding)
  notice.set(text ? {text, good} : null)
  if (good) hiding = window.setTimeout(() => notice.set(null), 4000)
}

/** What is being done, until the next notice. */
export function tellWaiting(text: string) {
  clearTimeout(hiding)
  notice.set({text, waiting: true})
}

/** Asks before doing it. The button is only red when something is lost. @param word what is typed to confirm, only for what touches everything */
export const ask = (title: string, text: string, verb: string, danger = true, word?: string) =>
  new Promise<boolean>(answer => question.set({id: ++asked, title, text, verb, danger, word, answer}))

/** Does something and shows the error, if there is one. Answers if it worked. */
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

/** At the bottom, a notice would cover Salvar when something is left to save, and the button to sign in. */
const TOASTS = 'fixed right-6 bottom-6 z-30 w-max max-w-[calc(100vw-32px)] in-[body:has([data-pending])]:bottom-22 max-md:inset-x-3 max-md:bottom-[calc(16px+env(safe-area-inset-bottom))] max-md:w-auto max-md:in-[body:has([data-pending])]:bottom-[calc(84px+env(safe-area-inset-bottom))] in-[body:has([data-door])]:top-5 in-[body:has([data-door])]:bottom-auto!'
export function Overlays() {
  const now = notice.use(), one = question.use(), top = layers.use().at(-1), Icon = now?.waiting ? LoaderCircle : now?.good ? Check : CircleAlert
  return <>
    {createPortal(<div className={TOASTS} role="status">{now && <div className={cx('flex min-h-11.5 animate-toast items-center gap-2.5 rounded-[23px] bg-raised py-[7px] pl-4.5 font-medium tracking-press shadow-notice', now.waiting ? 'pr-5' : 'pr-[7px]')}><Icon className={cx('flex-none', now.waiting ? 'animate-spin text-soft' : now.good ? 'text-[#bef264]' : 'text-red')} size={18} aria-hidden/>{now.text}{!now.waiting && <Button small look="quiet" icon={X} title="Fechar o aviso" onClick={() => tell('')}/>}</div>}</div>, top || document.body)}
    {one && <Confirm key={one.id} {...one}/>}
    <Tip/>
  </>
}

/** The name of what is under the mouse or in focus, for everything that has `data-tip`. It stays above even the windows. */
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
    const half = own.offsetWidth / 2 + 8 //close to the edge, the pill moves inwards
    own.style.left = Math.max(half, Math.min(document.documentElement.clientWidth - half, at.x)) + 'px'
  }, [at])
  return at && <div key={at.text + at.x} ref={pill} popover="manual" className={cx('pointer-events-none fixed inset-auto m-0 -translate-x-1/2 animate-tip rounded-full bg-ink px-[13px] py-[7px] text-md leading-[1.3] font-medium whitespace-nowrap text-on-ink', !at.under && '-translate-y-full')} aria-hidden style={{left: at.x, top: at.y}}>{at.text}</div>
}

function Confirm({id, title, text, verb, danger, word, answer}: Question) {
  const dialog = useRef<HTMLDialogElement>(null), [typed, type] = useState(''), wrong = !!word && typed.trim().toLowerCase() !== word.trim().toLowerCase()
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className={cx(WINDOW, 'w-[min(460px,100vw-32px)] p-7')} aria-labelledby="question" onClick={event => event.target === dialog.current && dialog.current?.close('')} onClose={event => {
    if (question.get()?.id === id) question.set(null) //another question may already be in its place
    answer(event.currentTarget.returnValue === 'yes')
  }}><form method="dialog"><h2 className={cx(QUESTION, 'mb-2')} id="question">{title}</h2><p className="text-soft">{text}</p>{word && <label className="mt-4.5 flex flex-col gap-2 font-medium"><span>Digite <b>{word}</b> para confirmar</span><Input autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} value={typed} onChange={event => type(event.target.value)}/></label>}
    <div className="mt-6.5 flex justify-end gap-2"><button className={buttonLook()} value="no" autoFocus={!word}>Cancelar</button><button className={buttonLook({look: danger ? 'danger' : 'main'})} value="yes" disabled={wrong}>{verb}</button></div></form></dialog>
}
