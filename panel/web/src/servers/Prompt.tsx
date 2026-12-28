import {ChevronRight} from 'lucide-react'
import {useRef, useState, type KeyboardEvent} from 'react'

/** O que já se digitou em cada servidor, e o que ficou escrito sem enviar. */
const histories = new Map<string, string[]>(), unsent = new Map<string, string>()

/** Onde se digita. As setas trazem o que já se mandou. `silent` diz por que não dá para digitar. */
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
  return <form className="prompt" onSubmit={event => {
    event.preventDefault()
    send()
  }}><ChevronRight size={18} aria-hidden/>
    <input value={text} disabled={!!silent} placeholder={silent || 'Digite um comando'} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={1000} enterKeyHint="send" aria-label={'Comando para ' + name}
      onChange={event => { at.current = history.length; write(event.target.value) }} onKeyDown={press}/></form>
}
