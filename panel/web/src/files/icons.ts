// The picture of each file and folder, by the name. The pictures are in FileIcon.tsx.
import type {Entry} from '../api/types'

const FOLDERS: [RegExp, string][] = [[/^(world|mundo)|^DIM-?\d/i, 'global'], [/^(plugins|mods)$/i, 'plugin'], [/^logs$|^crash-reports$|^debug$/i, 'log'], [/^(default)?configs?$/i, 'config'], [/^backups?$/i, 'backup'], [/^(\.?cache|te?mp)$/i, 'temp'],
  [/^(libraries|libs?|versions|bundler|\.fabric)$/i, 'lib'], [/^(data|playerdata|entities|region|poi|stats|advancements|players|users|userdata|database)$/i, 'database'], [/^(scripts?|functions?)$/i, 'scripts'], [/^(lang|langs|languages?|locales?|messages|translations)$/i, 'i18n'],
  [/^(assets|resources|resourcepacks|datapacks|textures|schematics|structures|maps)$/i, 'resource'], [/^(images|icons)$/i, 'images']]
const FILES: [RegExp, string][] = [[/\.jar$/i, 'jar'], [/\.(zip|gz|tgz|tar|rar|7z)$/i, 'zip'], [/\.mrpack$/i, 'mrpack'], [/\.log$/i, 'log'], [/\.json5?$/i, 'json'], [/\.ya?ml$/i, 'yaml'], [/\.toml$/i, 'toml'], [/\.env$/i, 'tune'], [/\.(properties|cfg|conf|ini)$/i, 'settings'],
  [/\.(png|jpe?g|gif|webp|ico)$/i, 'image'], [/\.svg$/i, 'svg'], [/\.(dat|mca|nbt|schem|schematic|litematic|mcfunction|mcmeta)(_old)?$/i, 'minecraft'], [/\.(db|sqlite3?|sql|h2)$/i, 'database'], [/\.(sh|bat|cmd)$/i, 'console'], [/\.ps1$/i, 'powershell'],
  [/\.java$/i, 'java'], [/\.class$/i, 'javaclass'], [/\.js$/i, 'javascript'], [/\.ts$/i, 'typescript'], [/\.lua$/i, 'lua'], [/\.py$/i, 'python'], [/\.html?$/i, 'html'], [/\.css$/i, 'css'], [/\.xml$/i, 'xml'], [/\.csv$/i, 'table'], [/\.lock$/i, 'lock'], [/\.(secret|pem|key)$/i, 'key'],
  [/\.(ogg|mp3|wav)$/i, 'audio'], [/\.md$/i, 'markdown'], [/\.(txt|sk)$/i, 'document']]

/** The name of the picture. @param open for a folder whose things are in sight */
export function iconOf({name, folder}: Pick<Entry, 'name' | 'folder'>, open = false) {
  const found = (folder ? FOLDERS : FILES).find(([names]) => names.test(name))?.[1]
  return folder ? 'folder' + (found ? '-' + found : '') + (open ? '-open' : '') : found || 'file'
}
/** All the names that `iconOf` can answer. */
export const ICONS = ['file', 'folder', 'folder-open', ...FILES.map(([, icon]) => icon), ...FOLDERS.flatMap(([, icon]) => [`folder-${icon}`, `folder-${icon}-open`])]
