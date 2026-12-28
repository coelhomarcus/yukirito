// What was typed in the files and isn't saved yet. It stays when the page changes, and is saved from anywhere.
import {api} from '../api/client'
import {put, queries, refresh} from '../api/watch'
import type {OpenedFile} from '../api/types'
import {drafts} from '../store'
import {isIn} from './place'

/** What was typed, with the version it started from. @see windows if its lines end as in Windows, which the editor doesn't keep */
export interface Draft { text: string, version: string, windows: boolean }
export const changes = drafts<Draft>()
export const keyOf = (server: string, path: string) => server + '/' + path

/** The files of a server with something to save. */
export const unsavedIn = (all: Readonly<Record<string, Draft>>, server: string) => Object.keys(all).filter(key => key.startsWith(server + '/')).map(key => key.slice(server.length + 1))
export const useUnsaved = (server: string) => unsavedIn(changes.use(), server)

const saving = new Map<string, Promise<void>>()
/** Saves what was typed in a file, if there is something. Pressing again while it saves waits for the same. */
export function save(server: string, path: string) {
  const key = keyOf(server, path), now = saving.get(key) || write(server, path).finally(() => saving.delete(key))
  saving.set(key, now)
  return now
}
async function write(server: string, path: string) {
  const key = keyOf(server, path), sent = changes.get(key)
  if (!sent) return
  const next = await api('save', {server, path, text: sent.windows ? sent.text.replaceAll('\n', '\r\n') : sent.text, version: sent.version})
  await put(['file', {server, path}], next) //before forgetting what was typed, so that the old text doesn't come back for an instant
  const later = changes.get(key) //what was typed while saving is still to be saved, now on top of the new version
  changes.set(key, later === sent || !later ? undefined : {...later, version: next.version!})
  void refresh('files')
}

/** With another name, what was typed and what is known of the file go along. */
export function follow(server: string, from: string, to: string) {
  for (const path of unsavedIn(changes.all(), server)) {
    if (!isIn(path, from)) continue
    const next = to + path.slice(from.length)
    queries.setQueryData(['file', {server, path: next}], queries.getQueryData<OpenedFile>(['file', {server, path}]))
    changes.set(keyOf(server, next), changes.get(keyOf(server, path)))
    changes.set(keyOf(server, path))
  }
}
export const forget = (server: string, paths: readonly string[]) => {
  for (const path of unsavedIn(changes.all(), server)) if (paths.some(one => isIn(path, one))) changes.set(keyOf(server, path))
}
