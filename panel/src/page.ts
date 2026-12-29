import {join} from 'node:path'

/** The page itself, for any place of the panel. */
export const PAGE = '/index.html'
const TYPES: Record<string, string> = {html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', svg: 'image/svg+xml', webp: 'image/webp', woff2: 'font/woff2', ttf: 'font/ttf'}

/** Where the pictures of the plugins and mods and the skins are, the only things the page takes from outside. */
const PICTURES = 'https://cdn.modrinth.com https://textures.minecraft.net'

/** Nothing from other sites, and no styles or scripts written in the page itself. The only form that leaves is the one that connects GitHub. */
export const policy = (styles = "'self'") => `default-src 'none'; script-src 'self'; style-src ${styles}; img-src 'self' data: ${PICTURES}; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action https://github.com; frame-ancestors 'none'`

/** What React Router reads in the page: the first part of the address, as in web/src/address.ts. A file open in the editor comes in it too, with any name. */
export const nameOf = (path: string) => /^\/(?:$|(?:servidor|modpacks|github|admin|conta)(?:\/|$))/.test(path) ? PAGE : path

/** @property small the same with gzip, missing when it is already compressed */
export interface Asset { type: string, body: Uint8Array<ArrayBuffer>, small?: Uint8Array<ArrayBuffer> }
/** @property version changes when any file of the page does, so that an open one knows that it is old */
export interface Page { files: Map<string, Asset>, version: string }

/**
 * The files of the page, which Vite makes from the web folder. Each name has a piece of what is in the file, as in
 * /assets/index-K6WC7Prb.js, so a copy kept from an old version is never used with the new ones.
 */
export async function load(folder = join(import.meta.dir, '../dist')): Promise<Page> {
  const read = async (name: string) => {
    const file = Bun.file(join(folder, name))
    if (!await file.exists()) throw Error(`Falta ${name} da página do painel. Compile antes: bun install && bun run build`)
    return file.bytes()
  }
  const asset = async (name: string): Promise<Asset> => {
    const type = TYPES[name.slice(name.lastIndexOf('.') + 1)]
    if (!type) throw Error('page.ts não tem o tipo de ' + name)
    const body = await read(name)
    return {type, body, ...type.startsWith('text/') && {small: Bun.gzipSync(body)}}
  }
  const list = await read('manifest.json'), names = new Set<string>()
  for (const {file, css = [], assets = []} of Object.values<{file: string, css?: string[], assets?: string[]}>(JSON.parse(new TextDecoder().decode(list)))) for (const name of [file, ...css, ...assets]) names.add(name)
  const files = new Map(await Promise.all([...names].map(async name => ['/' + name, await asset(name)] as const)))
  const page = await asset('index.html')
  files.set(PAGE, page)
  return {files, version: new Bun.CryptoHasher('sha256').update(list).update(page.body).digest('hex').slice(0, 12)}
}
