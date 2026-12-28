import {expect, test} from 'bun:test'
import {above, closed, erased, named, NOTHING, opened, outermost, renamed, unfolded} from './work'

const work = (last: string, ...tabs: string[]) => ({tabs, last, folders: [] as string[]})

test('a file opens next to the one in front, only once, with its folders in sight', () => {
  const one = opened(opened(work('a', 'a', 'b'), 'x/y/c'), 'b')
  expect(one).toEqual({tabs: ['a', 'x/y/c', 'b'], last: 'b', folders: ['x', 'x/y']})
  expect(above('x/y/c')).toEqual(['x', 'x/y'])
  expect(unfolded(NOTHING, 'x/y').folders).toEqual(['x', 'x/y'])
  expect(unfolded(NOTHING, '').folders).toEqual([])
})
test('closing the one in front shows its neighbour', () => {
  expect([closed(work('b', 'a', 'b', 'c'), ['b']).last, closed(work('c', 'a', 'b', 'c'), ['c']).last, closed(work('b', 'a', 'b', 'c'), ['b', 'c']).last, closed(work('a', 'a'), ['a']).last]).toEqual(['c', 'b', 'a', ''])
  expect(closed(work('b', 'a', 'b', 'c'), ['a'])).toEqual(work('b', 'b', 'c'))
})
test('what is in a folder follows it', () => {
  const before = {tabs: ['x/a', 'xy/a', 'x/z/b'], last: 'x/a', folders: ['x', 'x/z', 'xy']}
  expect(renamed(before, 'x', 'w/x')).toEqual({tabs: ['w/x/a', 'xy/a', 'w/x/z/b'], last: 'w/x/a', folders: ['w/x', 'w/x/z', 'xy']})
  expect(erased(before, ['x'])).toEqual({tabs: ['xy/a'], last: 'xy/a', folders: ['xy']})
  expect(outermost(['x', 'x/a', 'xy', 'x/z/b'])).toEqual(['x', 'xy'])
})
test('two files with the same name say where each one is', () =>
  expect(named(['a/config.yml', 'b/config.yml', 'config.yml', 'ops.json', 'c/lang/pt.yml', 'd/lang/pt.yml'])).toEqual([['config.yml', 'a'], ['config.yml', 'b'], ['config.yml', 'começo'], ['ops.json', ''], ['pt.yml', 'c/lang'], ['pt.yml', 'd/lang']]))
