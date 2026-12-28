import {useSyncExternalStore} from 'react'

export const PAGES = ['servidor', 'admin', 'conta'] as const
export type Page = typeof PAGES[number]

export interface Address {
  page: Page
  /** What is open in it: the id of the server, the tab and what is in it. */
  path: string
}

export function parse(hash: string): Address {
  let text = hash.replace(/^#\/?/, '')
  try {
    text = decodeURIComponent(text)
  } catch { /* a loose % in the address */ }
  const [name, path] = split(text)
  return (PAGES as readonly string[]).includes(name) ? {page: name as Page, path} : {page: 'servidor', path: ''}
}

/** The name of a file can have # and %, which mean something else in an address. */
const written = (path: string) => path.split('/').map(encodeURIComponent).join('/')
/** With nothing after it, the servers are where everything starts. */
export const link = (page: Page, path = '') => page === 'servidor' && !path ? '#' : '#' + page + (path && '/' + written(path))
export const go = (page: Page, path = '') => { location.hash = link(page, path) }
/** "arquivos/plugins/a.yml" into "arquivos" and "plugins/a.yml". */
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
