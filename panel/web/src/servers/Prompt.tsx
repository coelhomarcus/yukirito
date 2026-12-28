import {ChevronRight} from 'lucide-react'
import {useRef, useState, type KeyboardEvent} from 'react'

/** What was already typed in each server, and what was written and not sent. */
const histories = new Map<string, string[]>(), unsent = new Map<string, string>()

/** Where one types. The arrows bring what was already sent. `silent` says why typing isn't possible. */
export function Prompt({server, name, silent, run}: {server: string, name: string, silent?: string, run: (text: string) => void}) {
  if (!histories.has(server)) histories.set(server, [])
  const history = histories.get(server)!, at = useRef(history.length), [text, setText] = useState(unsent.get(server) || '')
  function write(next: string) {
    setText(next)
    unsent.set(server, next)
  }
  function send() {
    const line = text.trim().replace(/^\//, '')
    if (!line) return
    write('')
    if (history.at(-1) !== line) history.push(line)
    at.current = history.length
    run(line)
  }
  function press(event: KeyboardEvent) {
    const up = event.key === 'ArrowUp'
    if (event.nativeEvent.isComposing || !up && event.key !== 'ArrowDown') return
    at.current = Math.min(history.length, Math.max(0, at.current + (up ? -1 : 1)))
    write(history[at.current] || '')
    event.preventDefault()
  }
  return <form className="relative flex items-center gap-1.5 border-t border-line py-[7px] pr-2 pl-[13px] focus-within:border-pink/40" onSubmit={event => {
    event.preventDefault()
    send()
  }}><ChevronRight className="flex-none text-pink" size={18} aria-hidden/>
    <input className="h-[38px] min-w-0 flex-1 px-1 font-mono text-md outline-none placeholder:font-sans placeholder:text-base placeholder:text-faint disabled:cursor-default max-md:h-11 max-md:text-[16px]" value={text} disabled={!!silent} placeholder={silent || 'Digite um comando'} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={1000} enterKeyHint="send" aria-label={'Comando para ' + name}
      onChange={event => { at.current = history.length; write(event.target.value) }} onKeyDown={press}/></form>
}
