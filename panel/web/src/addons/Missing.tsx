// The mods that others ask for and aren't in the folder, as in a modpack that doesn't bring everything.
import {PackageX, Power, Search} from 'lucide-react'
import {Link, useNavigate} from 'react-router'
import type {Addon, Missing, Server} from '../api/types'
import {Block, Button, Note} from '../ui'
import {LINE, LINK} from '../ui/looks'
import {listPath, searchPath, useTurn} from './parts'

const count = (many: number) => many === 1 ? 'Falta 1 mod' : `Faltam ${many} mods`

/** Out of the page of the mods, it only leads there. */
export const MissingNote = ({server: {id, missing}, close}: {server: Server, close?: () => void}) => !!missing && <Note tone="warn" icon={PackageX} className="mb-gap">{count(missing)} que outros pedem, e sem {missing === 1 ? 'ele' : 'eles'} o servidor pode não ligar. <Link className={LINK} to={listPath(id)} onClick={close}>Ver em Mods</Link></Note>

/** Each one, with who asks for it and where to look for it. @param all those of the folder, for their names */
export function MissingMods({server, missing, all}: {server: Server, missing: Missing[], all: Addon[]}) {
  const navigate = useNavigate(), [busy, turn] = useTurn(server), named = (file: string) => all.find(one => one.file === file)?.title || file
  return <Block title={count(missing.length)} flush><p className="max-w-[75ch] pt-3.5 pb-2 text-soft">Outros mods pedem {missing.length === 1 ? 'este' : 'estes'}, e o servidor pode não ligar sem {missing.length === 1 ? 'ele' : 'eles'}. O que não estiver no Modrinth, baixe no site do autor e envie em Arquivos, na pasta mods.</p>
    <ul>{missing.map(({id, by, off}) => <li key={id} className={LINE + ' max-md:flex-wrap max-md:py-3.5!'}><div className="min-w-0 flex-1 wrap-anywhere"><b>{id}</b><small className="block text-md text-faint">Pedido por {by.slice(0, 3).map(named).join(', ')}{by.length > 3 && ` e mais ${by.length - 3}`}{off && '. Está na pasta, desligado'}</small></div>
      {off ? <Button small icon={Power} disabled={busy} onClick={() => turn({file: off, title: named(off)}, true)}>Ligar</Button> : <Button small icon={Search} onClick={() => navigate(searchPath(server.id) + '?busca=' + encodeURIComponent(id.replace(/[_-]+/g, ' ')))}>Buscar</Button>}</li>)}</ul></Block>
}
