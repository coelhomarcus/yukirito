// The icon of each file and folder, by the name.
import {Archive, Braces, Coffee, Database, Earth, FileArchive, FileCode, FileCog, FileText, Folder, FolderCog, Image, Link2, Lock, Puzzle, ScrollText, type LucideIcon} from 'lucide-react'
import type {Entry} from '../api/types'

const FOLDERS: [RegExp, LucideIcon][] = [[/^(world|mundo)|^DIM-?\d/i, Earth], [/^(plugins|mods)$/i, Puzzle], [/^logs$|^crash-reports$/i, ScrollText], [/^(default)?configs?$/i, FolderCog], [/^backups?$/i, Archive]]
const FILES: [RegExp, LucideIcon][] = [[/\.jar$/i, Coffee], [/\.(zip|gz|tgz|tar|rar|7z|mrpack)$/i, FileArchive], [/\.log$/i, ScrollText], [/\.json5?$/i, Braces], [/\.(ya?ml|toml|properties|cfg|conf|ini|env)$/i, FileCog],
  [/\.(png|jpe?g|gif|webp|ico)$/i, Image], [/\.(dat|mca|nbt|db|sqlite|schem|litematic)(_old)?$/i, Database], [/\.(sh|bat|js|ts|java|sk|mcfunction)$/i, FileCode], [/\.(lock|secret|pem|key)$/i, Lock]]

export function iconFor({name, folder, link}: Pick<Entry, 'name' | 'folder' | 'link'>): LucideIcon {
  if (link) return Link2
  return (folder ? FOLDERS : FILES).find(([names]) => names.test(name))?.[1] || (folder ? Folder : FileText)
}
