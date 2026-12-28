import {drafts} from '../store'

/** O que foi digitado num arquivo e ainda não foi salvo, com a versão em que se começou. */
export const changes = drafts<{text: string, version: string}>()
