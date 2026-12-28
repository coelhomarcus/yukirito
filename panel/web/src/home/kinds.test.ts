import {expect, test} from 'bun:test'
import {amounts, kindBy, KINDS, OWN, suggested} from './kinds'

test('each program is in a single kind', () => {
  const all = [...KINDS, OWN].flatMap(kind => kind.programs)
  expect(all.toSorted()).toEqual(['custom', 'fabric', 'forge', 'neoforge', 'paper', 'purpur', 'vanilla', 'velocity'])
})
test('only what fits in the machine is offered', () => {
  const mods = kindBy('mods')!, network = kindBy('network')!
  expect(amounts(mods)).toEqual([1024, 2048, 4096])
  expect([amounts(mods, 3000), suggested(mods, 3000)]).toEqual([[1024, 2048], 2048])
  expect([amounts(mods, 0), suggested(mods, 0)]).toEqual([[1024], 1024])
  expect([amounts(kindBy('pack')!), suggested(kindBy('pack')!)]).toEqual([[2048, 4096, 6144], 4096])
  expect([suggested(mods), suggested(kindBy('plugins')!), suggested(network)]).toEqual([4096, 2048, 512])
})
