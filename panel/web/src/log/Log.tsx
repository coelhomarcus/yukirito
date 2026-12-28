import {useState} from 'react'
import {api} from '../api/client'
import type {LogEntry, LogPage} from '../api/types'
import {queries, useLive} from '../api/watch'
import {did, iconOf, join, LOG_KINDS} from './entries'
import {attempt, Button, Failed, Glyph, Loading, SearchBox, Select, Since} from '../ui'
import {cx, DIVIDED, SURFACE} from '../ui/looks'
import {moment} from '../words'

const KINDS = LOG_KINDS.map(([kind, name]) => [kind, name] as const)

/** Who did what in the panel, from the newest to the oldest. */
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
  return <section className={SURFACE}>
    <div className="mb-3.5 flex items-center gap-x-3.5 gap-y-2.5 max-md:gap-x-2"><SearchBox className="max-w-[420px] flex-1" label="Procurar" value="" find={search => find({search, kind})}/><Select className="h-10 w-[210px] flex-none max-md:w-33" aria-label="O que mostrar" options={KINDS} value={kind} change={kind => find({search, kind})}/></div>
    {data && error && <p className="text-red" role="alert">{error.message}</p>}
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : !data.entries.length ? <p className="py-3.5 text-faint">{search || kind ? 'Nada com esse filtro.' : 'Nada aconteceu ainda.'}</p>
      : <div className={isPlaceholderData ? 'opacity-50' : undefined}><ul>{data.entries.map(entry => <Entry key={entry.id} entry={entry} named={!server}/>)}</ul>
        {data.more && <Button className="mt-4" disabled={busy || isPlaceholderData} onClick={older}>Mostrar mais</Button>}</div>}
  </section>
}

/** What erases, kills or failed. */
const ILL = /^(Apagou|Encerrou|Não conseguiu)/

/** Who, what and, below, to what, from where and how long ago. @param named if it says in which server it was */
function Entry({entry, named}: {entry: LogEntry, named: boolean}) {
  const Icon = iconOf(entry), {user, detail, name, ip, at} = entry
  return <li className={cx(DIVIDED, 'flex items-start gap-3.5 py-[13px]')}><Glyph className="size-10" icon={Icon} size={19} tone={ILL.test(entry.action) ? 'bad' : undefined}/><div className="min-w-0 flex-1"><p className="wrap-anywhere text-soft"><b className="text-ink">{user}</b> {did(entry)}</p>{detail && <p className="wrap-anywhere">{detail}</p>}<small className="mt-0.5 flex flex-wrap gap-x-3.5 text-sm text-faint">{named && name && <span>{name}</span>}<span>{ip}</span><span title={moment(at)}><Since at={at}/></span></small></div></li>
}
