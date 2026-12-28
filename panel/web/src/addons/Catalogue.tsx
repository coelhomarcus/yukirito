// What looking for a plugin, a mod or a modpack has in common: the filters on one side and what was found on the other.
import {Ban, Blocks, Check, ChevronLeft, ChevronRight, SlidersHorizontal, X} from 'lucide-react'
import {useRef, useState, type ReactNode} from 'react'
import {Link, useSearchParams} from 'react-router'
import type {Found} from '../api/types'
import {Button, Empty, Failed, Loading, Modal, SearchBox, Select, Tag} from '../ui'
import {cx, SURFACE} from '../ui/looks'
import {ago, compact, plural} from '../words'
import {COUNTS, howMany, NONE, ORDERS, orderOf, pages, PROGRAMS, readFilters, without, writeFilters, type Categories, type Filters} from './filters'
import {Picture} from './parts'

/** What is chosen, which is in the address. Another choice starts again from the first page. */
export function useFilters(categories: Categories) {
  const [address, setAddress] = useSearchParams(), filters = readFilters(address, categories)
  return {filters, back: address.toString(), set: (part: Partial<Filters>) => setAddress(writeFilters({...filters, page: 1, ...part}), {replace: true}), turn: (page: number) => setAddress(writeFilters({...filters, page}))}
}
export type Chosen = ReturnType<typeof useFilters>

/**
 * @param few what is looked for, like "plugins"
 * @param where what follows the number of those that were found, without any filter
 * @param side the filters
 * @param card one that was found
 */
export function Catalogue({few, categories, chosen: {filters, set, turn}, result: {data, error, isPlaceholderData}, where = '', none, side, card}:
  {few: string, categories: Categories, chosen: Chosen, result: {data?: {found: Found[], total: number}, error: Error | null, isPlaceholderData: boolean}, where?: string, none: string, side: ReactNode, card: (found: Found) => ReactNode}) {
  const [open, setOpen] = useState(false), top = useRef<HTMLDivElement>(null), count = howMany(filters), last = data ? Math.max(1, Math.ceil(data.total / filters.count)) : 1
  const go = (page: number) => {
    turn(page)
    top.current?.scrollIntoView()
  }
  const paging = last > 1 && <Pages now={filters.page} last={last} go={go}/>
  return <><div className="grid grid-cols-[270px_minmax(0,1fr)] items-start gap-5 max-lg:grid-cols-1">
      <aside className="max-lg:hidden" aria-label="Filtros">{side}</aside>
      <div ref={top} className="min-w-0 scroll-mt-6">
        <SearchBox large label={`Buscar ${few} no Modrinth`} value={filters.text} find={text => text === filters.text || set({text})} autoFocus/>
        <div className="mt-3 mb-3.5 flex flex-wrap items-center gap-2.5">
          <Button className="lg:hidden" icon={SlidersHorizontal} onClick={() => setOpen(true)}>Filtros{count > 0 && ` (${count})`}</Button>
          <label className="flex items-center gap-2.5 text-md text-faint max-md:flex-1 max-md:[&>span]:sr-only"><span>Ordenar por</span><Select className="h-10 w-48 max-md:w-full" options={ORDERS} value={orderOf(filters)} change={order => set({order})}/></label>
          <label className="flex items-center gap-2.5 text-md text-faint max-md:hidden"><span>Por página</span><Select className="h-10 w-20" options={COUNTS.map(one => [one, one] as const)} value={String(filters.count) as typeof COUNTS[number]} change={count => set({count: Number(count)})}/></label>
          <div className="ml-auto max-md:hidden">{paging}</div></div>
        <Chips categories={categories} filters={filters} set={set}/>
        {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : !data.found.length ? <Empty icon={Blocks}>{count ? `Nada com esses filtros${none}. Tire um deles e veja de novo.` : `Nada com “${filters.text}”${none}.`}</Empty> : <>
          <p className="mb-2.5 text-md text-faint" role="status">{plural(data.total, 'resultado', 'resultados')}{!count && !filters.text && where}</p>
          <ul className={cx('grid grid-cols-1 gap-2.5 transition-opacity', isPlaceholderData && 'opacity-50')}>{data.found.map(one => <li key={one.project}>{card(one)}</li>)}</ul>
          <div className="mt-5 flex justify-center">{paging}</div></>}</div></div>
    {open && <Modal size="slim" title="Filtros" close={() => setOpen(false)} foot={<>{count > 0 && <Button onClick={() => set(NONE)}>Limpar</Button>}<Button look="main" onClick={() => setOpen(false)}>{data ? `Ver ${plural(data.total, 'resultado', 'resultados')}` : 'Ver os resultados'}</Button></>}>{side}</Modal>}</>
}

/** One that was found. Clicking anywhere opens its page, except on what is in `act`. */
export const Card = ({found: {title, author, about, icon, downloads, followers, updated}, to, back, tags, act}: {found: Found, to: string, back: string, tags: ReactNode, act: ReactNode}) =>
  <article className="relative flex gap-4.5 rounded-surface bg-card p-4.5 transition-colors hover:bg-raised max-md:flex-wrap max-md:gap-x-3.5 max-md:gap-y-3">
    <Picture className="size-20 rounded-[18px] max-md:size-14 max-md:rounded-[15px]" size={32} icon={icon}/>
    <div className="min-w-0 flex-1"><h3 className="text-lg leading-tight tracking-name wrap-anywhere text-ink"><Link className="before:absolute before:inset-0 before:rounded-surface focus-visible:outline-none focus-visible:before:outline-2 focus-visible:before:outline-ink" to={to} state={{back}}>{title}</Link> <span className="text-md tracking-normal text-faint">de {author}</span></h3>
      <p className="mt-1 line-clamp-2 text-pretty wrap-anywhere text-soft" lang="en">{about}</p>
      <div className="mt-2.5 flex flex-wrap gap-1.5 max-md:hidden">{tags}</div></div>
    <div className="flex flex-none flex-col items-end justify-between gap-3 text-right text-md text-faint tabular-nums max-md:w-full max-md:flex-row max-md:items-center max-md:text-left">
      <p className="leading-[1.5]"><span className="text-soft">{compact(downloads)}</span> downloads<br/><span className="max-md:hidden"><span className="text-soft">{compact(followers)}</span> seguidores<br/></span>atualizado {ago(updated)}</p>
      <div className="relative">{act}</div></div></article>

export const tagsOf = (names: string[], categories: Categories) => names.map(name => Object.hasOwn(categories, name) && <Tag key={name}>{categories[name]!.name}</Tag>)

const Pages = ({now, last, go}: {now: number, last: number, go: (page: number) => void}) => <nav className="flex items-center gap-1" aria-label="Páginas"><Button small look="quiet" icon={ChevronLeft} title="Página anterior" disabled={now === 1} onClick={() => go(now - 1)}/>
  {pages(now, last).map((page, i) => page ? <button key={page} type="button" className="h-8 min-w-8 rounded-full px-2 text-md font-medium text-soft tabular-nums transition hover:bg-raised hover:text-ink aria-[current]:bg-picked aria-[current]:text-white max-md:h-11 max-md:min-w-10" aria-label={'Página ' + page} aria-current={page === now ? 'page' : undefined} onClick={() => page === now || go(page)}>{page.toLocaleString('pt-BR')}</button> : <span key={'gap' + i} className="px-1 text-faint" aria-hidden>…</span>)}
  <Button small look="quiet" icon={ChevronRight} title="Próxima página" disabled={now === last} onClick={() => go(now + 1)}/></nav>

/** The filters, one group under the other. */
export const Sides = ({children}: {children: ReactNode}) => <div className={cx(SURFACE, 'p-0! in-[dialog]:bg-transparent')}>{children}</div>
export const Group = ({title, about, children}: {title: string, about?: ReactNode, children: ReactNode}) => <section className="px-4.5 py-4 not-first:border-t not-first:border-line in-[dialog]:px-0"><h3 className="text-ink">{title}</h3>{about && <p className="mt-0.5 text-sm text-faint">{about}</p>}<div className="mt-2 grid gap-px">{children}</div></section>
export const CHOICE = 'flex min-h-9 w-full items-center gap-2.5 rounded-[12px] px-2.5 text-left font-medium transition-colors max-lg:min-h-11'

export const Only = ({on, change, children}: {on: boolean, change: (on: boolean) => void, children: ReactNode}) => <button type="button" role="checkbox" aria-checked={on} className={cx(CHOICE, '-mx-2.5 w-[calc(100%+20px)]! text-soft hover:text-ink aria-checked:text-ink')} onClick={() => change(!on)}>
  <span className={cx('grid size-5 flex-none place-items-center rounded-md transition-colors', on ? 'bg-ink text-on-ink' : 'bg-lit text-transparent')}><Check size={14} strokeWidth={3} aria-hidden/></span>{children}</button>

/** Each category can be asked for, or left out. */
export const CategoryGroup = ({categories, filters, set}: {categories: Categories, filters: Filters, set: Chosen['set']}) => <Group title="Categorias" about="Clique para escolher, ou no sinal ao lado para tirar.">{Object.entries(categories).map(([key, {name, icon: Icon}]) => {
  const on = filters.with.includes(key), off = filters.without.includes(key)
  return <div key={key} className={cx('group/one relative -mx-2.5 rounded-[12px] transition-colors', on ? 'bg-picked' : off ? 'bg-red/12' : 'hover:bg-raised in-[dialog]:hover:bg-hover')}>
    <button type="button" aria-pressed={on} className={cx(CHOICE, 'pr-10', on ? 'text-white' : off ? 'text-red line-through' : 'text-soft hover:text-ink')} onClick={() => set({with: on ? without(filters.with, key) : [...filters.with, key], without: without(filters.without, key)})}><Icon className={cx('flex-none', !on && !off && 'text-faint')} size={17} aria-hidden/>{name}</button>
    <button type="button" aria-pressed={off} aria-label={(off ? 'Voltar a mostrar ' : 'Tirar ') + name} data-tip={off ? 'Voltar a mostrar' : 'Tirar da busca'} className={cx('absolute inset-y-0 right-0 grid w-9 place-items-center rounded-[12px] transition max-lg:w-11', off ? 'text-red' : on ? 'text-white/70 hover:text-white' : 'text-faint hover:text-red md:not-focus-visible:opacity-0 md:group-hover/one:opacity-100')} onClick={() => set({without: off ? without(filters.without, key) : [...filters.without, key], with: without(filters.with, key)})}>{off ? <X size={16} aria-hidden/> : <Ban size={15} aria-hidden/>}</button></div>
})}</Group>

/** What is being filtered, each one with how to undo it. */
function Chips({categories, filters, set}: {categories: Categories, filters: Filters, set: Chosen['set']}) {
  const all: {name: string, undo: Partial<Filters>, bad?: boolean}[] = [
    ...filters.program ? [{name: PROGRAMS[filters.program]!, undo: {program: ''}}] : [], ...filters.minecraft ? [{name: 'Minecraft ' + filters.minecraft, undo: {minecraft: ''}}] : [],
    ...filters.fresh ? [{name: 'Só os que não tenho', undo: {fresh: false}}] : [], ...filters.alone ? [{name: 'Quem joga não precisa instalar', undo: {alone: false}}] : [], ...filters.open ? [{name: 'Código aberto', undo: {open: false}}] : [],
    ...filters.with.map(key => ({name: categories[key]!.name, undo: {with: without(filters.with, key)}})), ...filters.without.map(key => ({name: 'Sem ' + categories[key]!.name, undo: {without: without(filters.without, key)}, bad: true}))]
  if (!all.length) return null
  return <div className="mb-3.5 flex flex-wrap items-center gap-1.5">{all.map(({name, undo, bad}) => <button key={name} type="button" className={cx('flex min-h-8 items-center gap-1.5 rounded-full pr-2.5 pl-3.5 text-md font-medium transition', bad ? 'bg-red/12 text-red hover:bg-red/20' : 'bg-raised text-ink hover:bg-hover')} aria-label={'Tirar o filtro ' + name} onClick={() => set(undo)}>{name}<X size={14} aria-hidden/></button>)}
    <Button small look="quiet" onClick={() => set(NONE)}>Limpar filtros</Button></div>
}
