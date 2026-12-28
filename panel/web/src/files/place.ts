// The paths and the order of the files.
import type {Entry} from '../api/types'

export const inside = (folder: string, name: string) => folder ? folder + '/' + name : name
export const parentOf = (path: string) => path.split('/').slice(0, -1).join('/')
export const nameOf = (path: string) => path.split('/').at(-1)!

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
