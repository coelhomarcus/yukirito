import {ChevronRight} from 'lucide-react'
import {useEffect, useId, useMemo, useRef, useState, type KeyboardEvent} from 'react'
import type {Server} from '../api/types'
import {useWatch} from '../api/watch'
import {cx, MENU} from '../ui/looks'
import {commandsOf, complete, suggest, wantsNames} from './commands'

/** What was already typed in each server, and what was written and not sent. */
const histories = new Map<string, string[]>(), unsent = new Map<string, string>()

/** Where one types. The arrows bring what was already sent, and Tab completes. `silent` says why typing isn't possible. */
export function Prompt({server: {id: server, name, software, version, proxy}, silent, run}: {server: Server, silent?: string, run: (text: string) => void}) {
  if (!histories.has(server)) histories.set(server, [])
  const history = histories.get(server)!, at = useRef(history.length), [text, setText] = useState(unsent.get(server) || '')
  //`chosen` is the one that Tab already put in the text, of those that `typed` had
  const [typed, setTyped] = useState(''), [chosen, choose] = useState(-1), [closed, close] = useState(true), list = useId(), box = useRef<HTMLUListElement>(null), input = useRef<HTMLInputElement>(null)
  const {data: own} = useWatch('commands', {server}, 300_000, !silent), commands = useMemo(() => commandsOf({software, version, proxy}, own?.commands), [software, version, proxy, own])
  const {data: players} = useWatch('players', {server}, 15_000, !silent && !proxy && !closed && wantsNames(commands, typed))
  const found = useMemo(() => closed || silent ? [] : suggest(commands, typed, players), [closed, silent, commands, typed, players]), open = found.length > 0
  useEffect(() => { box.current?.children[chosen]?.scrollIntoView({block: 'nearest'}) }, [chosen]) //it may answer a promise, which React would take for what undoes it
  /** Puts one of them in the text. With only one, or a click, what comes after it is already suggested. */
  function take(i: number, done: boolean) {
    const next = complete(typed, found[i]!) + (done ? ' ' : '')
    write(next)
    if (!done) return choose(i)
    setTyped(next)
    choose(-1)
  }
  function write(next: string) {
    setText(next)
    unsent.set(server, next)
  }
  function send() {
    const line = text.trim().replace(/^\//, '')
    if (!line) return
    write('')
    close(true)
    if (history.at(-1) !== line) history.push(line)
    at.current = history.length
    run(line)
  }
  function press(event: KeyboardEvent) {
    const up = event.key === 'ArrowUp'
    if (event.nativeEvent.isComposing) return
    if (open && event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault()
      return found.length === 1 ? take(0, true) : take((chosen + (event.shiftKey ? chosen < 0 ? 0 : -1 : 1) + found.length) % found.length, false)
    }
    if (open && event.key === 'Escape') return close(true)
    if ( !up && event.key !== 'ArrowDown') return
    at.current = Math.min(history.length, Math.max(0, at.current + (up ? -1 : 1)))
    close(true)
    write(history[at.current] || '')
    event.preventDefault()
  }
  return <form className="relative flex items-center gap-1.5 border-t border-line py-[7px] pr-2 pl-[13px] focus-within:border-pink/40" onSubmit={event => {
    event.preventDefault()
    send()
  }}>{open && <ul ref={box} id={list} role="listbox" aria-label="Sugestões" className={cx(MENU, 'absolute bottom-[calc(100%+6px)] left-2.5 z-3 max-h-60 min-w-52 max-w-[calc(100%-20px)] overflow-y-auto overscroll-contain font-mono text-md')}>{found.map((one, i) => <li key={one} id={list + i} role="option" aria-selected={i === chosen} className="cursor-pointer rounded-[10px] px-3 py-1 wrap-anywhere text-soft hover:bg-white/6 hover:text-ink aria-selected:bg-white/10 aria-selected:text-ink max-md:py-2.5"
      onPointerDown={event => event.preventDefault()} onClick={() => { take(i, true); input.current?.focus() }}>{one}</li>)}</ul>}<ChevronRight className="flex-none text-pink" size={18} aria-hidden/>
    <input ref={input} role="combobox" aria-expanded={open} aria-controls={open ? list : undefined} aria-autocomplete="list" aria-activedescendant={open && chosen >= 0 ? list + chosen : undefined} onBlur={() => close(true)} className="h-[38px] min-w-0 flex-1 px-1 font-mono text-md outline-none placeholder:font-sans placeholder:text-base placeholder:text-faint disabled:cursor-default max-md:h-11 max-md:text-[16px]" value={text} disabled={!!silent} placeholder={silent || 'Digite um comando'} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={1000} enterKeyHint="send" aria-label={'Comando para ' + name}
      onChange={event => { at.current = history.length; write(event.target.value); setTyped(event.target.value); choose(-1); close(false) }} onKeyDown={press}/></form>
}
