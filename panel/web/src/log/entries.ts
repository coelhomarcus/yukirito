// O que o registro guarda, em palavras e ícones.
import {Archive, FileText, History, KeyRound, Power, TerminalSquare, type LucideIcon} from 'lucide-react'
import type {LogEntry, LogPage} from '../api/types'

export const LOG_KINDS: [kind: string, name: string, icon: LucideIcon][] = [['', 'Tudo', History], ['servidor', 'Servidores', Power], ['comando', 'Comandos', TerminalSquare], ['arquivo', 'Arquivos', FileText],
  ['backup', 'Backups', Archive], ['acesso', 'Entradas e senha', KeyRound]]

export const iconOf = (entry: LogEntry) => LOG_KINDS.find(([kind]) => kind === entry.kind)?.[2] || History
/** Junta a página mais nova com o que já se abriu de mais antigo. Se ficou um buraco entre as duas, o antigo sai. */
export function join(kept: LogPage | undefined, newest: LogPage): LogPage {
  const last = newest.entries.at(-1)?.id ?? 0, older = kept?.entries.filter(entry => entry.id < last) || []
  return newest.more && older.length && kept!.entries.some(entry => entry.id >= last) ? {entries: [...newest.entries, ...older], more: kept!.more} : newest
}

/** Para vir depois do nome de quem fez: "fulano ligou". */
export const did = (entry: LogEntry) => entry.action.replace(/^Comando$/, 'digitou').replace(/^./, first => first.toLowerCase())
