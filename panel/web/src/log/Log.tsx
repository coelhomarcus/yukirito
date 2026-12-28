import {useState} from 'react'
import {api} from '../api/client'
import type {LogEntry, LogPage} from '../api/types'
import {queries, useLive} from '../api/watch'
import {did, iconOf, join, LOG_KINDS} from './entries'
import {attempt, Button, Failed, Loading, SearchBox, Select, Since} from '../ui'
import {moment} from '../words'
import './log.css'

const KINDS = LOG_KINDS.map(([kind, name]) => [kind, name] as const)

/** Quem fez o quê no painel, do mais novo para o mais antigo. */
export function Log({server = ''}: {server?: string}) {
  const [{search, kind}, find] = useState({search: '', kind: ''}), [busy, setBusy] = useState(false), key = ['log', 'page', search, kind, server]
  const {data, error, isPlaceholderData} = useLive<LogPage>(key, async signal => join(queries.getQueryData(key), await api('log', {search, kind, before: 0, server}, signal)), 5000)
  async function older() {
    const before = data!.entries.at(-1)!.id
    setBusy(true)
    await attempt(async () => {
      const next = await api('log', {search, kind, before, server})
      await queries.cancelQueries({queryKey: key, exact: true})
      queries.setQueryData<LogPage>(key, now => now?.entries.at(-1)?.id === before ? {entries: [...now.entries, ...next.entries], more: next.more} : now)
    })
    setBusy(false)
  }
  return <section className="block log">
    <div className="choosing"><SearchBox label="Procurar" value="" find={search => find({search, kind})}/><Select aria-label="O que mostrar" options={KINDS} value={kind} change={kind => find({search, kind})}/></div>
    {data && error && <p className="bad" role="alert">{error.message}</p>}
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : !data.entries.length ? <p className="nothing">{search || kind ? 'Nada com esse filtro.' : 'Nada aconteceu ainda.'}</p>
      : <div className={isPlaceholderData ? 'waiting' : ''}><ul className="rows">{data.entries.map(entry => <Entry key={entry.id} entry={entry} named={!server}/>)}</ul>
        {data.more && <Button className="more" disabled={busy || isPlaceholderData} onClick={older}>Mostrar mais</Button>}</div>}
  </section>
}

/** O que apaga, derruba à força ou não deu certo. */
const ILL = /^(Apagou|Encerrou|Não conseguiu)/

/** Quem, o quê e, embaixo, no que, de onde e há quanto tempo. @param named se diz em qual servidor foi */
function Entry({entry, named}: {entry: LogEntry, named: boolean}) {
  const Icon = iconOf(entry), {user, detail, name, ip, at} = entry
  return <li className={ILL.test(entry.action) ? 'ill' : undefined}><span className="glyph"><Icon size={19} aria-hidden/></span><div><p><b>{user}</b> {did(entry)}</p>{detail && <p className="detail">{detail}</p>}<small>{named && name && <span>{name}</span>}<span>{ip}</span><span title={moment(at)}><Since at={at}/></span></small></div></li>
}
