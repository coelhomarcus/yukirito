import {expect, test} from 'bun:test'
import {ACCOUNT, ADMIN, FOLLOWED, GITHUB, HOME, MODPACKS, serverPath} from '../web/src/address'
import {type Asset, load, nameOf, PAGE} from './page'

const text = ({body}: Asset) => new TextDecoder().decode(body)

/** Without it, a type of file that Vite starts to make would only be missed by who opens the page that uses it. */
test('every file that is named is served', async () => {
  const {files} = await load(), missing: string[] = []
  let found = 0
  for (const [name, asset] of files) {
    if (!asset.small) continue
    for (const [, named] of text(asset).matchAll(/["'(`](?:\/assets|\.)\/([\w.-]+\.(?:js|css|png|webp|woff2))["')`]/g)) {
      if (!files.has('/assets/' + named)) missing.push(`${named} em ${name}`)
      found++
    }
  }
  expect(missing).toEqual([])
  expect(found).toBeGreaterThanOrEqual(4)
})
/** The security policy refuses what is written in the page itself. */
test('nothing is written in the page', async () => {
  const page = text((await load()).files.get(PAGE)!)
  expect(page).not.toMatch(/<style|<script(?![^>]*\bsrc=)|\s(?:style|on\w+)=/)
  for (const filled of ['{{nonce}}', '{{version}}']) expect(page).toContain(filled)
})
test('every place of the panel is the page', () => {
  for (const place of [HOME, ADMIN, ACCOUNT, MODPACKS, GITHUB, FOLLOWED, '/admin/atividade', '/github/owner/name.js', serverPath('abc12345'), serverPath('abc12345', 'editar/plugins/a.js')]) expect(nameOf(place)).toBe(PAGE)
  for (const other of ['/assets/index-1.js', '/administrador', '/favicon.ico', '/contas', '/githubs']) expect(nameOf(other)).toBe(other)
})
