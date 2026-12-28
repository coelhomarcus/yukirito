import {ArrowDown, Copy, Eraser} from 'lucide-react'
import {memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react'
import {api} from '../api/client'
import type {Server} from '../api/types'
import {Button, Choices, copy, SearchBox, tell} from '../ui'
import {cx} from '../ui/looks'
import {plural} from '../words'
import {clean, marked, type Kind, type Piece} from './lines'
import {Prompt} from './Prompt'
import {useConsole, type Row} from './useConsole'

/** The console of a server and where one types in it. */
export function Terminal({server}: {server: Server}) {
  const {rows, echo, wipe} = useConsole(server.id)
  const [search, find] = useState(''), [bad, setBad] = useState(false), wanted = useDeferredValue(search)
  const shown = useMemo(() => {
    const low = wanted.toLowerCase()
    return rows.filter(row => (!bad || row.kind !== 'info') && (!low || row.raw.toLowerCase().includes(low)))
  }, [rows, bad, wanted])

  //follows the end, until someone scrolls up to read
  const box = useRef<HTMLDivElement>(null), [following, setFollowing] = useState(true), seen = useRef(0)
  const bottom = useCallback(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight }, [])
  useLayoutEffect(() => {
    if (following) bottom()
  }, [shown, following, bottom])
  useEffect(() => {
    if (!following) return
    const watcher = new ResizeObserver(bottom)
    watcher.observe(box.current!)
    return () => watcher.disconnect()
  }, [following, bottom])
  function scrolled() {
    const node = box.current!, end = node.scrollHeight - node.scrollTop - node.clientHeight < 40
    if (!end && following) seen.current = rows.at(-1)?.id || 0
    if (end !== following) setFollowing(end)
  }
  const fresh = following ? 0 : shown.filter(row => row.id > seen.current).length

  async function run(text: string) {
    echo(text)
    setFollowing(true)
    try {
      await api('command', {server: server.id, text})
      tell('')
    } catch (e) {
      tell((e as Error).message)
    }
  }
  //it has the height of the numbers next to it, and not that of what is in it
  return <div className="@container-size flex min-h-[440px] flex-col rounded-surface bg-card">
    <div className="flex items-center gap-2.5 border-b border-line px-2.5 py-[9px] @max-[621px]:flex-wrap">
      <SearchBox small className="shrink basis-70 @max-[621px]:grow @max-[621px]:basis-full" label="Procurar no console" value="" find={text => { find(text); setFollowing(true) }}/>
      <Choices label="Quais linhas" options={[[false, 'Tudo'], [true, 'Avisos e erros']]} value={bad} change={value => { setBad(value); setFollowing(true) }}/>
      <span className="ml-auto flex gap-0.5"><Button small look="quiet" icon={Copy} title="Copiar o que aparece" disabled={!shown.length} onClick={() => copy(shown.map(row => (row.kind === 'own' ? '> ' : '') + row.raw).join('\n'), 'Console copiado.')}/>
        <Button small look="quiet" icon={Eraser} title="Limpar, só nesta tela" onClick={wipe}/></span>
    </div>
    <div className="relative flex min-h-0 flex-1 bg-back">
      <div className="min-w-0 flex-1 overflow-auto overscroll-contain pt-2.5 pb-3.5 font-mono text-sm leading-[1.6] [font-variant-ligatures:none] focus-visible:-outline-offset-2 max-md:text-xs max-md:leading-[1.6]" ref={box} role="log" tabIndex={0} aria-label={'Console de ' + server.name} onScroll={scrolled}>
        {shown.map(row => <Printed key={row.id} row={row} search={wanted}/>)}
        {!shown.length && <p className="animate-late px-4.5 py-1 font-sans text-base leading-normal text-faint">{!rows.length ? 'Nada no console ainda.' : wanted ? 'Nenhuma linha com esse texto.' : 'Nenhum aviso ou erro.'}</p>}
      </div>
      {!following && <Button small look="main" className="absolute right-5.5 bottom-3.5 shadow-tip" icon={ArrowDown} onClick={() => setFollowing(true)}>{fresh ? plural(fresh, 'linha nova', 'linhas novas') : 'Ir para o fim'}</Button>}
    </div>
    <Prompt server={server.id} name={server.name} silent={server.install === 'INSTALLING' ? 'Instalando: ainda não recebe comandos' : server.install === 'FAILED' ? 'Não instalou: não recebe comandos' : server.state === 'OFF' ? 'Desligado: não recebe comandos' : server.state === 'LOST' ? 'Sem resposta: não recebe comandos' : undefined} run={run}/>
  </div>
}

/** How each piece that stands out is painted. */
const LOOKS: Record<string, string> = {
  dim: 'text-faint', number: 'text-[#8ec5ff]', quote: 'text-[#9fdc92]', mark: 'rounded-[3px] bg-[#f5b83d] text-[#14110a]', bold: 'font-medium',
  c0: 'text-term-0', c1: 'text-term-1', c2: 'text-term-2', c3: 'text-term-3', c4: 'text-term-4', c5: 'text-term-5', c6: 'text-term-6', c7: 'text-term-7',
  c8: 'text-term-8', c9: 'text-term-9', ca: 'text-term-a', cb: 'text-term-b', cc: 'text-term-c', cd: 'text-term-d', ce: 'text-term-e', cf: 'text-term-f'
}
const pieces = (all: Piece[]) => all.map(([text, look], i) => look ? <span key={i} className={cx(...look.split(' ').map(one => LOOKS[one]))}>{text}</span> : text)

/** A line and its text, by the severity. */
const KINDS: Record<Kind, [line: string, text: string]> = {
  info: ['border-transparent', ''], warn: ['border-yellow bg-[#f5b83d0d]', 'text-[#ffd98a]'], error: ['border-red bg-red/9', 'text-[#ffb3b5]'],
  own: ['mt-1.5 border-pink', "font-medium text-[#ffb8da] before:content-['>_']"]
}
const Printed = memo(({row: {kind, rest, time, from, ours, text, pieces: painted}, search}: {row: Row, search: string}) => <div className={cx('grid grid-cols-[8ch_minmax(0,1fr)] gap-[2ch] border-l-3 py-px pr-4 pl-[13px] hover:bg-white/3 max-md:grid-cols-1 max-md:gap-0 max-md:py-0.5 max-md:pr-3 max-md:pl-2.5', KINDS[kind][0])}>
  <span className="text-[#73738a] max-md:text-[11px] max-md:empty:hidden">{pieces(marked(time || '', search))}</span>
  <span className={cx('min-w-0 whitespace-pre-wrap wrap-anywhere', KINDS[kind][1], rest && 'pl-[2ch] opacity-80')}>{from && <span className={cx("text-[#b9a2f7] after:font-normal after:text-[#5d5d72] after:content-['_›_']", ours && 'font-bold')}>{pieces(marked(from, search))}</span>}{pieces(search ? marked(clean(text), search) : painted)}</span></div>)
