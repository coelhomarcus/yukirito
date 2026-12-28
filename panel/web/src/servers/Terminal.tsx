import {ArrowDown, Copy, Eraser} from 'lucide-react'
import {memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react'
import {api} from '../api/client'
import type {Server} from '../api/types'
import {Button, Choices, copy, SearchBox, tell} from '../ui'
import {plural} from '../words'
import {clean, marked, type Piece} from './lines'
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
  return <div className="terminal">
    <div className="tools">
      <SearchBox label="Procurar no console" value="" find={text => { find(text); setFollowing(true) }}/>
      <Choices label="Quais linhas" options={[[false, 'Tudo'], [true, 'Avisos e erros']]} value={bad} change={value => { setBad(value); setFollowing(true) }}/>
      <span className="right"><Button small look="quiet" icon={Copy} title="Copiar o que aparece" disabled={!shown.length} onClick={() => copy(shown.map(row => (row.kind === 'own' ? '> ' : '') + row.raw).join('\n'), 'Console copiado.')}/>
        <Button small look="quiet" icon={Eraser} title="Limpar, só nesta tela" onClick={wipe}/></span>
    </div>
    <div className="screen">
      <div className="lines" ref={box} role="log" tabIndex={0} aria-label={'Console de ' + server.name} onScroll={scrolled}>
        {shown.map(row => <Printed key={row.id} row={row} search={wanted}/>)}
        {!shown.length && <p className="nothing">{!rows.length ? 'Nada no console ainda.' : wanted ? 'Nenhuma linha com esse texto.' : 'Nenhum aviso ou erro.'}</p>}
      </div>
      {!following && <Button small className="end" icon={ArrowDown} onClick={() => setFollowing(true)}>{fresh ? plural(fresh, 'linha nova', 'linhas novas') : 'Ir para o fim'}</Button>}
    </div>
    <Prompt server={server.id} name={server.name} silent={server.install === 'INSTALLING' ? 'Instalando: ainda não recebe comandos' : server.install === 'FAILED' ? 'Não instalou: não recebe comandos' : server.state === 'OFF' ? 'Desligado: não recebe comandos' : server.state === 'LOST' ? 'Sem resposta: não recebe comandos' : undefined} run={run}/>
  </div>
}

const pieces = (all: Piece[]) => all.map(([text, look], i) => look ? <span key={i} className={look}>{text}</span> : text)

const Printed = memo(({row, search}: {row: Row, search: string}) => <div className={row.kind + (row.rest ? ' rest' : '')}>
  <span className="time">{pieces(marked(row.time || '', search))}</span>
  <span className="text">{row.from && <span className={row.ours ? 'from ours' : 'from'}>{pieces(marked(row.from, search))}</span>}{pieces(search ? marked(clean(row.text), search) : row.pieces)}</span></div>)
