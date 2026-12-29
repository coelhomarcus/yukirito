import {expect, test} from 'bun:test'
import {read, Skins} from './skins'

const CODE = '1a4af718455d4aab528e7a61f86fa25e6a369d1768dcb13f7df319a713eb810b', URL = 'http://textures.minecraft.net/texture/' + CODE
const profile = (textures: object) => ({properties: [{name: 'textures', value: Buffer.from(JSON.stringify({textures})).toString('base64')}]})

test('the code and the arms come from the profile', () => {
  expect(read(profile({SKIN: {url: URL}}))).toEqual({kind: 'OWN', code: CODE})
  expect(read(profile({SKIN: {url: URL, metadata: {model: 'slim'}}}))).toEqual({kind: 'OWN', code: CODE, slim: true})
})
test('without one of its own it is the standard', () => {
  for (const textures of [{}, {CAPE: {url: URL}}]) expect(read(profile(textures))).toEqual({kind: 'STANDARD'})
  expect(read({properties: []})).toEqual({kind: 'STANDARD'})
})
test('nothing but a code gets through', () => {
  for (const url of ['http://example.com/<script>', 'http://example.com/..', URL + '?a']) expect(read(profile({SKIN: {url}}))).toEqual({kind: 'STANDARD'})
})
test('a name that no account can have is not asked about', async () => {
  for (const name of ['.bedrock', '../profile', 'a?b', '', 'name_that_is_too_long', 'a\n']) expect(await new Skins().of(name)).toEqual({kind: 'NOBODY'})
})
