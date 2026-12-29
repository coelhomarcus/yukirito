// What the activity keeps, in words and icons.
import {Archive, ShieldCheck, ArchiveRestore, ArchiveX, Ban, Bell, CalendarClock, Copy, Download, FileArchive, FilePlus, FileText, FolderGit2, FolderInput, FolderOutput, FolderPlus, History, KeyRound, LogIn, LogOut, PackageOpen, Pencil, Play, Plus, Power, RefreshCw, RotateCw, ShieldAlert, Skull, SlidersHorizontal, Square, SquareTerminal, Trash2, Unlink, Upload, UserPlus, Users, Blocks, Image as ImageIcon, type LucideIcon} from 'lucide-react'
import type {LogEntry, LogPage} from '../api/types'

export const LOG_KINDS: [kind: string, name: string, icon: LucideIcon][] = [['', 'Tudo', History], ['servidor', 'Servidores', Power], ['comando', 'Comandos', SquareTerminal], ['arquivo', 'Arquivos', FileText], ['jogador', 'Jogadores', Users],
  ['backup', 'Backups', Archive], ['acesso', 'Entradas e senha', KeyRound]]

/** By the start of what was done. What isn't here uses the icon of the subject. */
const DEEDS: [string, LucideIcon][] = [['Desligou', Square], ['Reiniciou', RotateCw], ['Mandou desligar', Square], ['Mandou reiniciar', RotateCw], ['Cancelou', Ban], ['Exportou', FolderOutput], ['Trocou o aplicativo', ShieldCheck], ['Encerrou uma sessão', LogOut], ['Encerrou as outras', LogOut], ['Encerrou', Skull], ['Criou o servidor', Plus], ['Importou o servidor', PackageOpen], ['Trouxe o servidor', PackageOpen], ['Criou a conta', UserPlus], ['Criou a pasta', FolderPlus], ['Mudou o nome', Pencil], ['Mudou a configuração', SlidersHorizontal], ['Mudou as opções', SlidersHorizontal], ['Mudou o ícone', ImageIcon], ['Tirou o ícone', ImageIcon], ['Mandou reinstalar', RefreshCw], ['Mandou trocar a versão', RefreshCw], ['Mandou atualizar', RefreshCw], ['Deixou de seguir', Unlink], ['Conectou o GitHub', FolderGit2], ['Conectou o Discord', Bell], ['Mudou o que é avisado', Bell], ['Desconectou', Unlink], ['Instalou', Blocks], ['Removeu', Trash2],
  ['Mandou restaurar', ArchiveRestore], ['Apagou o backup', ArchiveX], ['Apagou', Trash2], ['Mudou a agenda', CalendarClock], ['Agendou', CalendarClock], ['Tirou da agenda', CalendarClock], ['Rodou', Play], ['Moveu', FolderInput], ['Copiou', Copy], ['Compactou', FileArchive], ['Extraiu', PackageOpen],
  ['Editou', Pencil], ['Criou', FilePlus], ['Enviou', Upload], ['Baixou', Download], ['Entrou', LogIn], ['Não conseguiu', ShieldAlert]]
export const iconOf = (entry: LogEntry) => DEEDS.find(([start]) => entry.action.startsWith(start))?.[1] || LOG_KINDS.find(([kind]) => kind === entry.kind)?.[2] || History
/** Joins the newest page with the older ones already open. If there is a gap between the two, the old ones leave. */
export function join(kept: LogPage | undefined, newest: LogPage): LogPage {
  const last = newest.entries.at(-1)?.id ?? 0, older = kept?.entries.filter(entry => entry.id < last) || []
  return newest.more && older.length && kept!.entries.some(entry => entry.id >= last) ? {entries: [...newest.entries, ...older], more: kept!.more} : newest
}

/** To come after the name of who did it: "fulano ligou". */
export const did = (entry: LogEntry) => entry.action.replace(/^Comando$/, 'digitou').replace(/^./, first => first.toLowerCase())
