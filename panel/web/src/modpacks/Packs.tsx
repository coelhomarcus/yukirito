import {Server as ServerIcon} from 'lucide-react'
import {HOME, MODPACKS} from '../address'
import {useWatch} from '../api/watch'
import {Card, Catalogue, CategoryGroup, CHOICE, Group, Only, Sides, tagsOf, useFilters} from '../addons/Catalogue'
import {asked, PACKS, PROGRAMS} from '../addons/filters'
import {openPack, openSentPack} from '../home/Create'
import {Mark} from '../marks/Mark'
import {Back, Button, Heading, Select, Tag} from '../ui'
import {cx} from '../ui/looks'
import {SendPack} from './Send'

export const packPath = (slug: string) => MODPACKS + '/' + encodeURIComponent(slug)
/** What a modpack is made for, by what the catalogue tells of it. */
export const programsOf = (categories: string[]) => Object.keys(PROGRAMS).filter(id => categories.includes(id))

/** Where to choose the modpack of a new server. Only those that work in one, with a program that the panel installs. */
export function Packs() {
  const chosen = useFilters(PACKS), {filters, set, back} = chosen, {program, minecraft} = filters
  const result = useWatch('modpacks', {...asked(filters), program, minecraft}, 600_000), {data: game} = useWatch('versions', {software: 'vanilla'}, 3_600_000)
  const versions = game?.versions || [], known = !minecraft || versions.includes(minecraft) ? versions : [minecraft, ...versions]
  const side = <Sides>
    <Group title="Versão do Minecraft"><Select className="h-10 w-full" options={[['', 'Qualquer uma'], ...known.map(one => [one, one] as const)]} value={minecraft} change={minecraft => set({minecraft})}/></Group>
    <Group title="Programa" about="Vem com o modpack. Se não souber, deixe todos.">{Object.entries(PROGRAMS).map(([id, name]) => <button key={id} type="button" aria-pressed={program === id} className={cx(CHOICE, '-mx-2.5 w-[calc(100%+20px)]!', program === id ? 'bg-picked text-white' : 'text-soft hover:bg-raised hover:text-ink in-[dialog]:hover:bg-hover')} onClick={() => set({program: program === id ? '' : id})}><Mark software={id} size={24}/>{name}</button>)}</Group>
    <Group title="Mostrar"><Only on={filters.alone} change={alone => set({alone})}>Quem joga não precisa instalar</Only><Only on={filters.open} change={open => set({open})}>Só de código aberto</Only></Group>
    <CategoryGroup categories={PACKS} filters={filters} set={set}/></Sides>
  return <><Back to={HOME}>Servidores</Back><Heading part title="Criar com um modpack" about="Muitos mods que já funcionam juntos. Quase sempre, quem joga instala o mesmo."><SendPack done={openSentPack}>Enviar um .mrpack meu</SendPack></Heading>
    <Catalogue few="modpacks" categories={PACKS} chosen={chosen} result={result} where=" que funcionam em servidores" none="" side={side} card={found => <Card found={found} to={packPath(found.slug)} back={back}
      tags={<>{found.client !== 'required' && <Tag tone="on">Quem joga não precisa instalar</Tag>}{found.minecraft && <Tag>Minecraft {minecraft || found.minecraft}</Tag>}{programsOf(found.categories).filter(id => !program || id === program).map(id => <Tag key={id}>{PROGRAMS[id]}</Tag>)}{tagsOf(found.categories, PACKS)}</>}
      act={<Button small icon={ServerIcon} onClick={() => openPack(found, {wanted: {program, minecraft}})}>Criar servidor</Button>}/>}/></>
}
