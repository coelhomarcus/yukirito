import {useCallback, useEffect, useRef, useState} from 'react'
import {api} from '../api/client'
import {painted, parse, type Kind, type Piece} from './lines'

const MOST_LINES = 3000, AGAIN = 2000

export interface Row {
  id: number
  raw: string
  text: string
  time?: string
  from?: string
  ours?: boolean
  kind: Kind
  /** It continues the line above. */
  rest: boolean
  pieces: Piece[]
}

/** The lines of the console of a server, which arrive by themselves, with those of the installation. */
export function useConsole(server: string) {
  const [rows, setRows] = useState<Row[]>([]), last = useRef<Kind>('info'), id = useRef(0)

  const push = useCallback((added: Row[]) => setRows(rows => [...rows, ...added].slice(-MOST_LINES)), [])
  const wipe = useCallback(() => {
    last.current = 'info'
    setRows([])
  }, [])
  /** What was typed here shows before the server answers. */
  const echo = useCallback((text: string) => push([{id: ++id.current, raw: text, text, time: new Date().toLocaleTimeString('pt-BR'), kind: 'own', rest: false, pieces: [[text]]}]), [push])

  useEffect(() => {
    const control = new AbortController(), {signal} = control
    async function follow() {
      let start = '', after = 0
      while (!signal.aborted) {
        try {
          const page = await api('console', {server, start, after}, signal)
          if (signal.aborted) return
          if (start && page.start !== start) wipe()
          start = page.start
          after = page.next
          if (page.lines.length) push(page.lines.map(raw => {
            const line = parse(raw), kind = last.current = line.kind ?? last.current //the lines below an error don't say the severity, but belong to it
            return {...line, id: ++id.current, raw, kind, rest: !line.kind, pieces: kind === 'error' ? [[line.text]] : painted(line.text)}
          }))
        } catch {
          if (!signal.aborted) await new Promise(done => setTimeout(done, AGAIN))
        }
      }
    }
    follow()
    return () => control.abort()
  }, [server, push, wipe])
  return {rows, echo, wipe}
}
