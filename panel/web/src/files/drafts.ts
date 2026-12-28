import {drafts} from '../store'

/** What was typed in a file and isn't saved yet, with the version it started from. */
export const changes = drafts<{text: string, version: string}>()
