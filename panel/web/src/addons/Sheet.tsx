// The page of a project of the catalogue, be it a plugin, a mod or a modpack.
import {Bug, BookOpen, Code, ExternalLink, MessagesSquare, SearchX, type LucideIcon} from 'lucide-react'
import {useState, type ReactNode} from 'react'
import {useLocation, useSearchParams} from 'react-router'
import type {Sheet} from '../api/types'
import {useWatch} from '../api/watch'
import {Block, Choices, Empty, Failed, Loading, Modal} from '../ui'
import {ADVANCED, Opens} from '../ui/Advanced'
import {DIVIDED} from '../ui/looks'
import {ago, compact, moment} from '../words'
import {tagsOf} from './Catalogue'
import {Markdown} from './Description'
import type {Categories} from './filters'
import {Picture} from './parts'

const LINKS: Record<string, {name: string, icon: LucideIcon}> = {source: {name: 'Código', icon: Code}, wiki: {name: 'Guia', icon: BookOpen}, issues: {name: 'Avisar de um erro', icon: Bug}, discord: {name: 'Discord', icon: MessagesSquare}}

/** Asks about one, by the name in its address. @param types of what it can be here */
export function useSheet(project: string, types: string[]) {
  const {data, error} = useWatch('project', {project}, 600_000), sheet = data && (data.slug === project || data.project === project) ? data : undefined
  return {sheet: sheet && types.includes(sheet.type) ? sheet : undefined, waiting: sheet ? <Empty icon={SearchX}>Isto não é um {types[0]}.</Empty> : error ? /404/.test(error.message) || /não existe/.test(error.message) ? <Empty icon={SearchX}>O Modrinth não tem nada com este nome.</Empty> : <Failed>{error.message}</Failed> : <Loading/>}
}

type Part = 'sobre' | 'versoes' | 'imagens'
/** @param acts what can be done with it @param notes what has to be known before @param facts only of this kind of project @param versions what the part with that name shows */
export function SheetPage({sheet, categories, acts, notes, facts, versions: list}: {sheet: Sheet, categories: Categories, acts: ReactNode, notes?: ReactNode, facts?: ReactNode, versions: ReactNode}) {
  const {title, about, author, icon, downloads, followers, updated, published, license, links, versions, gallery, slug} = sheet, [address, setAddress] = useSearchParams(), {state} = useLocation()
  const asked = address.get('parte'), part: Part = asked === 'versoes' || asked === 'imagens' && gallery.length ? asked : 'sobre'
  const newest = versions.filter(version => /^\d+(\.\d+)+$/.test(version)).sort((a, b) => b.localeCompare(a, 'en', {numeric: true})).slice(0, 8)
  return <><header className="mb-6 flex items-start gap-5 max-md:flex-wrap max-md:gap-4">
      <Picture className="size-24 rounded-[22px] max-md:size-16 max-md:rounded-[17px]" size={38} icon={icon}/>
      <div className="min-w-0 flex-1"><h2 className="text-2xl leading-tight tracking-title wrap-anywhere">{title}{author && <span className="ml-2 text-md tracking-normal text-faint">de {author}</span>}</h2><p className="mt-1 max-w-[75ch] text-pretty text-soft" lang="en">{about}</p>
        <p className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-md text-faint"><span><span className="text-soft">{compact(downloads)}</span> downloads</span><span><span className="text-soft">{compact(followers)}</span> seguidores</span><span>atualizado {ago(updated)}</span>{tagsOf(sheet.categories, categories)}</p></div>
      <div className="flex flex-none flex-wrap items-center gap-2.5 max-md:w-full max-md:*:flex-1">{acts}</div></header>
    {notes}
    <div className="mb-3.5"><Choices label="O que ver" options={[['sobre', 'Descrição'], ['versoes', 'Versões'], ...gallery.length ? [['imagens', `Imagens (${gallery.length})`] as const] : []]} value={part} change={next => setAddress(next === 'sobre' ? {} : {parte: next}, {replace: true, state})}/></div>
    <div className="grid grid-cols-[minmax(0,1fr)_290px] items-start gap-gap max-lg:grid-cols-1">
      {part === 'versoes' ? list : part === 'imagens' ? <Gallery sheet={sheet}/> : <section className="min-w-0 rounded-surface bg-card px-pad py-pad">{sheet.body.trim() ? <Markdown text={sheet.body}/> : <p className="text-faint">Quem fez não escreveu uma descrição.</p>}</section>}
      <aside className="grid grid-cols-1 gap-gap"><Block title="Detalhes" flush><dl>
          {facts}
          <Fact name="Licença">{!license ? 'O autor não disse' : license.startsWith('LicenseRef') ? license.replace(/^LicenseRef-/, '').replaceAll('-', ' ') : license}</Fact><Fact name="Última atualização">{moment(updated)}</Fact><Fact name="Publicado em">{moment(published)}</Fact>
          {newest.length > 0 && <Fact name="Minecraft, os mais novos">{newest.join(', ')}</Fact>}</dl></Block>
        <Block title="Links" flush><ul>{Object.entries(links).map(([key, to]) => { const {name, icon: Icon} = LINKS[key]!; return <Out key={key} to={to} icon={Icon}>{name}</Out> })}<Out to={'https://modrinth.com/project/' + slug} icon={ExternalLink}>Página no Modrinth</Out></ul></Block></aside></div></>
}

export const Fact = ({name, children}: {name: string, children: ReactNode}) => <div className={DIVIDED + ' py-2.5'}><dt className="text-md text-faint">{name}</dt><dd className="mt-px wrap-anywhere">{children}</dd></div>
const Out = ({to, icon: Icon, children}: {to: string, icon: LucideIcon, children: ReactNode}) => <li className={DIVIDED}><a className="flex min-h-11 items-center gap-3 font-medium underline-offset-3 hover:underline" href={to} target="_blank" rel="noreferrer"><Icon className="text-faint" size={17} aria-hidden/>{children}</a></li>

/** What changed in it, only asked for when it is opened. */
export function News({release}: {release: string}) {
  const [open, setOpen] = useState(false), {data, error} = useWatch('news', {release}, 3_600_000, open)
  return <details className={ADVANCED + ' mt-1 text-md'} onToggle={event => setOpen(event.currentTarget.open)}><summary><Opens/>O que mudou</summary>{open && (data ? data.text.trim() ? <Markdown text={data.text}/> : <p className="text-faint">Quem fez não disse o que mudou.</p> : error ? <p className="text-red">{error.message}</p> : <p className="text-faint">Carregando</p>)}</details>
}

function Gallery({sheet: {gallery}}: {sheet: Sheet}) {
  const [open, setOpen] = useState<Sheet['gallery'][number]>()
  return <><ul className="grid grid-cols-2 gap-gap max-md:grid-cols-1">{gallery.map(one => <li key={one.url}><button type="button" className="block w-full overflow-hidden rounded-surface bg-card text-left transition-colors hover:bg-raised" onClick={() => setOpen(one)}><img className="aspect-video w-full object-cover" src={one.url} alt="" loading="lazy"/><span className="block px-4.5 py-3 font-medium wrap-anywhere">{one.title || 'Ver maior'}</span></button></li>)}</ul>
    {open && <Modal size="huge" title={open.title || 'Imagem'} close={() => setOpen(undefined)}><img className="mx-auto max-h-[70dvh] rounded-field" src={open.url} alt={open.title}/></Modal>}</>
}
