// What is open in the editor of each server: the files in the tabs and the folders whose things are in sight.
import {store} from '../store'
import {isIn, nameOf, parentOf} from './place'

export interface Work {
  /** The files in the tabs, in their order. */
  tabs: readonly string[]
  /** The last one that was in front. */
  last: string
  /** The folders whose things are in sight. */
  folders: readonly string[]
}
export const NOTHING: Work = {tabs: [], last: '', folders: []}

/** Every folder that leads to a path. */
export const above = (path: string) => path.split('/').slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join('/'))

const joined = (all: readonly string[], more: readonly string[]) => [...all, ...more.filter(one => !all.includes(one))]
/** In front, with its folder in sight. A new one goes next to the one that was in front. */
export function opened({tabs, last, folders}: Work, path: string): Work {
  const at = tabs.indexOf(last) + 1 || tabs.length
  return {tabs: tabs.includes(path) ? tabs : tabs.toSpliced(at, 0, path), last: path, folders: joined(folders, above(path))}
}
/** Without some of the tabs. If the one in front is one of them, its neighbour takes its place. */
export function closed(work: Work, paths: readonly string[]): Work {
  const tabs = work.tabs.filter(tab => !paths.includes(tab)), at = work.tabs.indexOf(work.last)
  if (!paths.includes(work.last)) return {...work, tabs}
  const next = [...work.tabs.slice(at + 1), ...work.tabs.slice(0, Math.max(at, 0)).toReversed()].find(tab => !paths.includes(tab)) || ''
  return {...work, tabs, last: next}
}
export const unfolded = (work: Work, folder: string): Work => ({...work, folders: joined(work.folders, folder ? [...above(folder), folder] : [])})
export const folded = (work: Work, folder: string): Work => ({...work, folders: work.folders.filter(one => one !== folder)})
/** With another name or in another place, what is in it goes along. */
export function renamed({tabs, last, folders}: Work, from: string, to: string): Work {
  const now = (path: string) => isIn(path, from) ? to + path.slice(from.length) : path
  return {tabs: tabs.map(now), last: now(last), folders: folders.map(now)}
}
/** What was erased, and everything in it. */
export function erased(work: Work, paths: readonly string[]): Work {
  const gone = (path: string) => paths.some(one => isIn(path, one))
  return {...closed(work, work.tabs.filter(gone)), folders: work.folders.filter(folder => !gone(folder))}
}

/** The name of each tab. The ones that repeat say in which folder they are. */
export function named(tabs: readonly string[]): [name: string, folder: string][] {
  return tabs.map(tab => {
    const twins = tabs.filter(other => other !== tab && nameOf(other) === nameOf(tab))
    if (!twins.length) return [nameOf(tab), '']
    const folder = parentOf(tab), short = nameOf(folder)
    return [nameOf(tab), folder ? twins.some(other => nameOf(parentOf(other)) === short) ? folder : short : 'começo']
  })
}

/** Only the paths that aren't already inside another one of them. */
export const outermost = (paths: readonly string[]) => paths.filter(path => !paths.some(other => other !== path && isIn(path, other)))

// ---- kept while the browser's tab is open, even if the page is reloaded

const KEY = 'files', works = store<Readonly<Record<string, Work>>>(read())
function read(): Record<string, Work> {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) || '{}') as Record<string, Work>
  } catch {
    return {}
  }
}
export const useWork = (server: string) => works.use()[server] || NOTHING
export const workOf = (server: string) => works.get()[server] || NOTHING
export function setWork(server: string, change: (work: Work) => Work) {
  works.set({...works.get(), [server]: change(workOf(server))})
  try {
    sessionStorage.setItem(KEY, JSON.stringify(works.get()))
  } catch {} //without room or permission, it only doesn't survive a reload
}
