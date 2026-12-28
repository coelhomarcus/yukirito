// The paths and the order of the files.
import type {Entry} from '../api/types'

export const inside = (folder: string, name: string) => folder ? folder + '/' + name : name
export const parentOf = (path: string) => path.split('/').slice(0, -1).join('/')
export const nameOf = (path: string) => path.split('/').at(-1)!
/** If a path is that one, or something inside it. */
export const isIn = (path: string, folder: string) => path === folder || path.startsWith(folder + '/')

const order = new Intl.Collator('pt-BR', {numeric: true})
/** The folders first, and each group by name. */
export const sorted = (files: readonly Entry[]) => files.toSorted((a, b) => Number(!!b.folder) - Number(!!a.folder) || order.compare(a.name, b.name))

/** Why a name can't be used. Empty if it can. */
export function mistakeIn(name: string, files: readonly Entry[] = [], own = '') {
  if (!name) return 'Falta o nome.'
  if (/[/\\]/.test(name) || name === '.' || name === '..') return 'Um nome não tem barras.'
  return name !== own && files.some(one => one.name === name) ? 'Já existe algo com esse nome.' : ''
}
/** What is written as a destination, like "/plugins/" or "plugins/Essentials". */
export const cleaned = (path: string) => path.split('/').map(part => part.trim()).filter(Boolean).join('/')

export const isZip = (name: string) => /\.zip$/i.test(name)

/** What the text of a file is written in. */
export function languageName(path: string) {
  const end = /\.(\w+)$/.exec(path)?.[1]?.toLowerCase() || ''
  return {yml: 'YAML', yaml: 'YAML', json: 'JSON', json5: 'JSON', mcmeta: 'JSON', toml: 'TOML', properties: 'Properties', log: 'Registro', md: 'Markdown', sk: 'Skript'}[end] || 'Texto'
}
