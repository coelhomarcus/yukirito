import {expect, test} from 'bun:test'
import {asked, howMany, NONE, orderOf, PACKS, pages, readFilters, usual, writeFilters} from './filters'

test('the address keeps the filters', () => {
  const address = 'busca=casas&ordem=follows&com=economy%2Csocial&sem=cursed&aberto=1&por=50&pagina=3'
  const filters = readFilters(new URLSearchParams(address))
  expect(writeFilters(filters).toString()).toBe(address)
  expect(howMany(filters)).toBe(4)
  expect(asked(filters, ['x'])).toMatchObject({from: 100, count: 50, order: 'follows', with: ['economy', 'social'], without: ['cursed'], hidden: []})
})

test('what is wrong in the address is ignored', () => {
  const filters = readFilters(new URLSearchParams('ordem=price&com=nada,economy,economy&sem=economy&por=7&pagina=-2'))
  expect(filters).toMatchObject({with: [], without: ['economy'], count: 20, page: 1, order: undefined})
  expect(orderOf(filters)).toBe('downloads')
  expect(orderOf({...filters, text: 'a'})).toBe('relevance')
})

test('the pages around the open one', () => {
  expect(pages(1, 1)).toEqual([1])
  expect(pages(1, 40)).toEqual([1, 2, 0, 40])
  expect(pages(4, 40)).toEqual([1, 2, 3, 4, 5, 0, 40])
  expect(pages(20, 40)).toEqual([1, 0, 19, 20, 21, 0, 40])
})

test('the modpacks have their own filters', () => {
  const address = 'programa=fabric&minecraft=1.21.1&com=quests', filters = readFilters(new URLSearchParams(address), PACKS)
  expect(writeFilters(filters).toString()).toBe(address)
  expect(howMany(filters)).toBe(3)
  expect(howMany({...filters, ...NONE})).toBe(0)
  expect(readFilters(new URLSearchParams('programa=toString&minecraft=../1&com=economy'), PACKS)).toMatchObject({program: '', minecraft: '', with: []})
})

test('the version of a modpack is the one that was being filtered', () => {
  const one = (id: string, software: string, minecraft: string, type: 'release' | 'beta' = 'release') => ({id, version: id, type, at: 0, size: 0, needs: [], software, minecraft})
  const all = {releases: [one('d', 'fabric', '1.21.1', 'beta'), one('c', 'fabric', '1.21.1'), one('b', 'forge', '1.20.1'), one('a', 'fabric', '1.20.1')], choice: 'c'}
  expect([usual(all), usual(all, {program: '', minecraft: '1.20.1'}), usual(all, {program: 'fabric', minecraft: '1.20.1'}), usual(all, {program: 'neoforge', minecraft: ''})].map(found => found?.id)).toEqual(['c', 'b', 'a', 'c'])
})
