import {useSyncExternalStore} from 'react'

export const PAGES = ['servidor', 'admin', 'conta'] as const
export type Page = typeof PAGES[number]

export interface Address {
  page: Page
  /** O que está aberto nela: o id do servidor, a aba e o que há nela. */
  path: string
}

export function parse(hash: string): Address {
  let text = hash.replace(/^#\/?/, '')
  try {
    text = decodeURIComponent(text)
  } catch { /* um % solto no endereço */ }
  const [name, path] = split(text)
  return (PAGES as readonly string[]).includes(name) ? {page: name as Page, path} : {page: 'servidor', path: ''}
}

/** Um nome de arquivo pode ter # e %, que no endereço querem dizer outra coisa. */
const written = (path: string) => path.split('/').map(encodeURIComponent).join('/')
/** Sem nada depois, os servidores são o começo de tudo. */
export const link = (page: Page, path = '') => page === 'servidor' && !path ? '#' : '#' + page + (path && '/' + written(path))
export const go = (page: Page, path = '') => { location.hash = link(page, path) }
/** "arquivos/plugins/a.yml" em "arquivos" e "plugins/a.yml". */
export const split = (path: string): [head: string, rest: string] => {
  const at = path.indexOf('/')
  return at < 0 ? [path, ''] : [path.slice(0, at), path.slice(at + 1)]
}

let now = parse(location.hash)

export const useAddress = () => useSyncExternalStore(changed => {
  const listen = () => {
    now = parse(location.hash)
    changed()
  }
  addEventListener('hashchange', listen)
  return () => removeEventListener('hashchange', listen)
}, () => now)
