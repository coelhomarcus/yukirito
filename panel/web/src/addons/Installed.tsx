import {Blocks, FileBox, History, Info, Plus, RefreshCw, Settings2, Trash2, Users} from 'lucide-react'
import {useState} from 'react'
import {useNavigate} from 'react-router'
import {fileAt} from '../address'
import {api} from '../api/client'
import type {Addon, Server} from '../api/types'
import {refresh} from '../api/watch'
import {plain} from '../shell/found'
import {useBusy} from '../servers/actions'
import {isRunning, kindOf} from '../state'
import {ask, Block, Button, Choice, Empty, Failed, Heading, Loading, More, Note, SearchBox, Switch} from '../ui'
import {AT_END, LINE} from '../ui/looks'
import {bytes, plural} from '../words'
import {OwnPack} from '../modpacks/Own'
import {ForPlayers} from '../modpacks/Players'
import {MissingMods} from './Missing'
import {about, called, later, Picture, projectPath, searchPath, useInstalled, useTurn} from './parts'
import {UpdateAddons} from './Update'

/** From how many on it is worth searching among them. */
const MANY = 8

/** The plugins, mods or datapacks of a server: those with something newer first. */
export function Installed({server, packs}: {server: Server, packs?: boolean}) {
  const {id} = server, {many, few, one} = called(server, packs), {data, error} = useInstalled(id, packs), [working, work] = useBusy(), [turning, turn] = useTurn(server, packs), [text, find] = useState(''), [updating, setUpdating] = useState<Addon[]>(), [players, setPlayers] = useState(false), busy = working || turning, navigate = useNavigate(), on = isRunning(server) && !server.outdated
  const all = data?.installed || [], old = all.filter(each => each.update), found = all.filter(each => plain(`${each.title || ''} ${each.file}`).includes(plain(text)))
  async function update(those: Addon[]) {
    const good = await work(async () => { for (const {title, update} of those) await api('install', {server: id, release: update!.id, name: `${title} ${update!.version}`, ...about(packs)}) }, (those.length === 1 ? `${those[0]!.title} atualizado.` : 'Tudo atualizado.') + later(server))
    await refresh('addons')
    return good
  }
  async function remove({file, title}: Addon) {
    if (!await ask(`Remover ${title || file}?`, packs ? 'O arquivo some do mundo. O que ele já criou no mundo pode ficar, ou sumir ao ligar.' : 'O arquivo some da pasta. As configurações dele ficam, para o caso de você instalar de novo.', 'Remover')) return
    await work(() => api('uninstall', {server: id, file, ...about(packs)}), 'Removido.' + later(server))
    await refresh('addons')
  }
  const list = (those: Addon[]) => <ul>{those.map(each => <Item key={each.file} addon={each} packs={packs} busy={busy} off={!isRunning(server)} turn={() => turn(each, !!each.off)} settings={() => navigate(fileAt(id, each.settings!))} on={on} open={part => navigate(projectPath(id, each.slug!, packs) + (part ? '?parte=versoes' : ''))} update={() => setUpdating([each])} remove={() => remove(each)}/>)}</ul>
  const newer = found.filter(each => each.update), same = found.filter(each => !each.update)
  return <><Heading part title={many} about={!data || all.length ? undefined : packs ? 'Mudam o jogo de dentro do mundo, como receitas, estruturas e regras. Do catálogo do Modrinth.' : `Coisas novas para o ${kindOf(server)}, do catálogo do Modrinth.`}>{all.length >= MANY && <SearchBox className="w-72 max-md:basis-full!" label={`Procurar nos ${plural(all.length, 'instalado', 'instalados')}`} value="" find={find}/>}{one === 'mod' && server.install === 'READY' && <Button icon={Users} onClick={() => setPlayers(true)}>Pacote para quem joga</Button>}<Button look="main" icon={Plus} onClick={() => navigate(searchPath(id, packs))}>Adicionar {few}</Button></Heading>
    {server.outdated && <Note tone="warn">Algo mudou e só vale depois de reiniciar.</Note>}
    {!packs && (data || error) && (server.pack || data?.missing) && <div className="mb-gap grid grid-cols-1 gap-gap">{data?.missing && <MissingMods server={server} missing={data.missing} all={all}/>}{server.pack && <OwnPack server={server}/>}</div>}
    {!packs && server.pack?.needed && newer.length > 0 && <Note>Estes mods são do modpack {server.pack.title} {server.pack.version}. Ao atualizar um deles, quem joga pode precisar da mesma versão.</Note>}
    {data?.silent && <Note tone="warn">O Modrinth não respondeu: por enquanto aparecem só os nomes dos arquivos.</Note>}
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : !all.length ? <Block title="Instalados"><Empty icon={Blocks}>Nenhum {one} ainda. Busque um para adicionar, ou envie o {packs ? '.zip em Arquivos, na pasta datapacks do mundo' : `.jar em Arquivos, na pasta ${few}`}.</Empty></Block> : <div className="grid grid-cols-1 gap-gap">
      {newer.length > 0 && <Block title="Com versão nova" note={newer.length} aside={old.length > 1 && !text && <Button small icon={RefreshCw} disabled={busy} onClick={() => setUpdating(old)}>Atualizar os {old.length}</Button>} flush>{list(newer)}</Block>}
      {same.length > 0 && <Block title={old.length ? 'Em dia' : 'Instalados'} note={same.length} flush>{list(same)}</Block>}
      {!found.length && <Empty icon={Blocks}>Nenhum instalado com “{text}”.</Empty>}</div>}
    {updating && <UpdateAddons packs={packs} server={server} those={updating} busy={busy} go={() => update(updating)} close={() => setUpdating(undefined)}/>}
    {players && <ForPlayers server={server} close={() => setPlayers(false)}/>}</>
}

/** One of them, with what is done the most in sight: updating it and changing its settings. */
function Item({addon, packs, busy, on, off, turn, settings, open, update, remove}: {addon: Addon, packs?: boolean, busy: boolean, on: boolean, off: boolean, turn: () => void, settings: () => void, open: (versions?: boolean) => void, update: () => void, remove: () => void}) {
  const {title, size, version, icon} = addon, file = addon.file.replace(/\.disabled$/, ''), name = title || file, said = title ? `Versão ${version}, ${bytes(size)}` : `${bytes(size)}. Não é do Modrinth: atualize enviando outro arquivo`
  return <li className={LINE + ' min-h-18! has-[[data-open]]:relative has-[[data-open]]:z-3 max-md:flex-wrap max-md:py-3.5!'}>
    {title ? <Picture icon={icon}/> : <span className="grid size-11 flex-none place-items-center rounded-[13px] bg-raised text-faint"><FileBox size={22} strokeWidth={1.5} aria-hidden/></span>}
    <div className="min-w-0 flex-1 wrap-anywhere">{title ? <button type="button" className="text-left font-medium underline-offset-3 hover:underline" onClick={() => open()}>{title}</button> : <b>{file}</b>}
      <small className="block text-md text-faint">{addon.off && <span className="text-yellow">Desligado. </span>}{said}</small></div>
    <div className="flex items-center gap-2 max-md:order-1 max-md:w-full max-md:flex-wrap max-md:*:flex-1 max-md:empty:hidden">
      {addon.update && <Button small icon={RefreshCw} disabled={busy} onClick={update}>Atualizar para {addon.update.version}</Button>}
      {addon.settings && <Button small icon={Settings2} onClick={settings}>Configurar</Button>}</div>
    <Switch label={name + ' ligado'} on={!addon.off} disabled={busy} change={turn}/>
    <More className={'relative ' + AT_END} title={'Mais de ' + name}>
      {title && <Choice icon={Info} onClick={() => open()}>Ver a página dele</Choice>}
      {title && <Choice icon={History} onClick={() => open(true)}>Trocar a versão</Choice>}
      {!packs && !addon.settings && <Choice icon={Settings2} disabled>{on ? 'Não tem configurações' : 'Configurações só depois de ' + (off ? 'ligar' : 'reiniciar')}</Choice>}
      <Choice icon={Trash2} bad disabled={busy} onClick={remove}>Remover</Choice></More></li>
}
