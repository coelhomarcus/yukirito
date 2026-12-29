import {Check, Download} from 'lucide-react'
import {useState} from 'react'
import type {Found, Server} from '../api/types'
import {useWatch} from '../api/watch'
import {Mark} from '../marks/Mark'
import {kindOf} from '../state'
import {Back, Button, Heading, Tag} from '../ui'
import {Card, Catalogue, CategoryGroup, Group, Only, Sides, tagsOf, useFilters} from './Catalogue'
import {asked, CATEGORIES} from './filters'
import {about, called, Install, listPath, projectPath, useInstalled} from './parts'

/** Where to look for more plugins, mods or datapacks, of those that serve in this server. */
export function Search({server, packs}: {server: Server, packs?: boolean}) {
  const {id} = server, {few, many, one} = called(server, packs), chosen = useFilters(CATEGORIES), {filters, set, back} = chosen, {data: mine} = useInstalled(id, packs), have = mine?.installed.flatMap(one => one.project || []) || []
  const result = useWatch('search', {server: id, ...asked(filters, have), ...about(packs)}, 600_000, !!mine || !filters.fresh), [picked, pick] = useState<Found>()
  const side = <Sides>
    <Group title="Seu servidor" about={`Só aparecem os ${few} que servem nele.`}><p className="flex items-center gap-2.5 font-medium"><Mark software={server.software} size={26}/>{kindOf(server)}</p></Group>
    <Group title="Mostrar"><Only on={filters.fresh} change={fresh => set({fresh})}>Só os que não tenho</Only>{one === 'mod' && <Only on={filters.alone} change={alone => set({alone})}>Quem joga não precisa instalar</Only>}<Only on={filters.open} change={open => set({open})}>Só de código aberto</Only></Group>
    <CategoryGroup categories={CATEGORIES} filters={filters} set={set}/></Sides>
  return <><Back to={listPath(id, packs)}>{many}</Back><Heading part title={'Adicionar ' + few}/>
    <Catalogue few={few} categories={CATEGORIES} chosen={chosen} result={result} where={` para o ${kindOf(server)}`} none=" para este servidor" side={side} card={found => <Card found={found} to={projectPath(id, found.slug, packs)} back={back}
      tags={<>{found.client === 'required' && one === 'mod' && <Tag tone="busy">Quem joga precisa instalar</Tag>}{tagsOf(found.categories, CATEGORIES)}</>}
      act={have.includes(found.project) ? <Tag tone="on"><Check size={14} aria-hidden/>Instalado</Tag> : <Button small icon={Download} onClick={() => pick(found)}>Instalar</Button>}/>}/>
    {picked && <Install packs={packs} server={server} project={picked} close={() => pick(undefined)}/>}</>
}
