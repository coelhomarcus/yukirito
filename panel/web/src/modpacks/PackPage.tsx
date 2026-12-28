import {Server as ServerIcon} from 'lucide-react'
import {useLocation, useParams} from 'react-router'
import {MODPACKS} from '../address'
import type {PackRelease, Sheet} from '../api/types'
import {useWatch} from '../api/watch'
import {PACKS, PROGRAMS, readFilters, usual} from '../addons/filters'
import {RELEASES} from '../addons/parts'
import {Fact, News, SheetPage, useSheet} from '../addons/Sheet'
import {openPack} from '../home/Create'
import {Back, Block, Button, Loading, Note, Tag} from '../ui'
import {DIVIDED} from '../ui/looks'
import {moment} from '../words'

/** All about a modpack, before creating a server with it. */
export function PackPage() {
  const {pack = ''} = useParams(), {state} = useLocation(), {sheet, waiting} = useSheet(pack, ['modpack']), back = (state as {back?: string} | null)?.back
  return <><Back to={MODPACKS + (back ? '?' + back : '')}>Voltar para a busca</Back>{sheet ? <Opened sheet={sheet} wanted={readFilters(new URLSearchParams(back), PACKS)}/> : waiting}</>
}

function Opened({sheet, wanted}: {sheet: Sheet, wanted: {program: string, minecraft: string}}) {
  const {data} = useWatch('modpack', {project: sheet.project}, 600_000), releases = data?.releases, newest = data && usual(data, wanted)
  return <SheetPage sheet={sheet} categories={PACKS} versions={<Versions sheet={sheet} releases={releases}/>}
    acts={<Button look="main" icon={ServerIcon} disabled={!releases?.length} onClick={() => openPack(sheet, {wanted})}>Criar servidor</Button>}
    notes={releases && !releases.length && <Note tone="warn">Nenhuma versão deste modpack funciona num servidor daqui.</Note>}
    facts={<>{newest && <Fact name="Roda em">{PROGRAMS[newest.software]} {newest.minecraft}</Fact>}<Fact name="Quem joga precisa instalar">{sheet.client === 'required' ? 'Sim, o mesmo modpack' : 'Não, segundo o autor'}</Fact></>}/>
}

function Versions({sheet, releases}: {sheet: Sheet, releases?: PackRelease[]}) {
  if (!releases) return <Loading/>
  return <Block title="Versões" note={releases.length} flush={releases.length > 0}>{!releases.length ? <p className="text-soft">Nenhuma funciona num servidor daqui.</p> : <ul>{releases.map(one => <li key={one.id} className={DIVIDED + ' py-3.5'}>
    <div className="flex items-center gap-3.5 max-md:flex-wrap"><div className="min-w-0 flex-1 wrap-anywhere"><b className="inline-flex flex-wrap items-center gap-2">{one.version}{one.type !== 'release' && <Tag tone="busy">{RELEASES[one.type]}, em teste</Tag>}</b><small className="block text-md text-faint">{PROGRAMS[one.software]} {one.minecraft}, {moment(one.at)}</small></div>
      <Button small icon={ServerIcon} onClick={() => openPack(sheet, {release: one.id})}>Criar com esta</Button></div>
    <News release={one.id}/></li>)}</ul>}</Block>
}
