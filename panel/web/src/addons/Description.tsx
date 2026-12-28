import {Fragment, useMemo, type ReactNode} from 'react'
import {cx, LINK} from '../ui/looks'
import {isOurs, markdown, safe, type Inline, type Piece} from './markdown'

/** Without anything to show, as in a link that only has a picture of another site. */
const isBlank = (of: Inline[]): boolean => of.every(one => typeof one === 'string' ? !one.trim() : one.kind === 'break' || one.kind === 'image' ? !(one.kind === 'image' && (isOurs(one.from) || one.alt)) : isBlank(one.of))

const Words = ({of}: {of: Inline[]}): ReactNode => of.map((one, i) => {
  if (typeof one === 'string') return <Fragment key={i}>{one}</Fragment>
  if (one.kind === 'break') return <br key={i}/>
  if (one.kind === 'image') return isOurs(one.from) ? <img key={i} className="my-1 inline-block h-auto max-w-full rounded-lg align-middle" src={one.from} alt={one.alt} loading="lazy"/> : one.alt && <span key={i}>{one.alt}</span>
  if (one.kind === 'code') return <code key={i} className="rounded-md bg-raised px-1.5 py-px font-mono text-[.88em] text-ink"><Words of={one.of}/></code>
  if (one.kind === 'link') {
    const to = safe(one.to)
    return isBlank(one.of) ? null : to ? <a key={i} className={LINK} href={to} target="_blank" rel="noreferrer"><Words of={one.of}/></a> : <Words key={i} of={one.of}/>
  }
  return one.kind === 'strong' ? <b key={i} className="text-ink"><Words of={one.of}/></b> : one.kind === 'em' ? <em key={i}><Words of={one.of}/></em> : <s key={i}><Words of={one.of}/></s>
})

const HEADINGS = ['mt-7 text-xl tracking-title', 'mt-7 text-xl tracking-title', 'mt-6 text-lg', 'mt-5 text-base', 'mt-5 text-base', 'mt-5 text-base']
const Pieces = ({of}: {of: Piece[]}): ReactNode => of.map((one, i) => {
  if (one.kind === 'text') return isBlank(one.of) ? null : <p key={i}><Words of={one.of}/></p>
  if (one.kind === 'heading') return <p key={i} role="heading" aria-level={Math.min(6, one.level + 2)} className={cx('font-medium text-ink first:mt-0', HEADINGS[one.level - 1])}><Words of={one.of}/></p>
  if (one.kind === 'code') return <pre key={i} className="overflow-x-auto rounded-field bg-back px-4 py-3.5 font-mono text-sm leading-[1.6]">{one.text}</pre>
  if (one.kind === 'quote') return <blockquote key={i} className="grid grid-cols-1 gap-3 rounded-field bg-raised px-4 py-3"><Pieces of={one.of}/></blockquote>
  if (one.kind === 'line') return <hr key={i} className="my-2 border-line"/>
  if (one.kind === 'table') return <div key={i} className="overflow-x-auto"><table className="min-w-1/2 text-left"><thead><tr>{one.head.map((cell, at) => <th key={at} className="border-b border-line py-2 pr-5 font-medium text-ink"><Words of={cell}/></th>)}</tr></thead>
    <tbody>{one.rows.map((row, at) => <tr key={at}>{row.map((cell, at) => <td key={at} className="border-b border-line py-2 pr-5 align-top"><Words of={cell}/></td>)}</tr>)}</tbody></table></div>
  const items = one.items.map((item, at) => <li key={at} className="pl-1"><div className="grid grid-cols-1 gap-2"><Pieces of={item}/></div></li>), look = 'grid list-outside grid-cols-1 gap-1.5 pl-5 marker:text-faint'
  return one.start === undefined ? <ul key={i} className={cx(look, 'list-disc')}>{items}</ul> : <ol key={i} className={cx(look, 'list-decimal')} start={one.start}>{items}</ol>
})

/** What somebody wrote about their plugin or mod, almost always in English. */
export function Markdown({text}: {text: string}) {
  const read = useMemo(() => markdown(text), [text])
  return <div className="grid grid-cols-1 gap-3.5 leading-[1.6] wrap-anywhere text-soft" lang="en"><Pieces of={read}/></div>
}
