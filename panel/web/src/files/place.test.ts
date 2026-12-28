import {expect, test} from 'bun:test'
import {cleaned, inside, mistakeIn, nameOf, parentOf, sorted} from './place'

const file = (name: string, folder?: boolean) => ({name, folder, size: 1, modified: 0})

test('the paths', () => {
  expect([inside('', 'a'), inside('b/c', 'a'), parentOf('b/c/a'), parentOf('a'), nameOf('b/c/a')]).toEqual(['a', 'b/c/a', 'b/c', '', 'a'])
  expect(['/plugins/', ' plugins / x ', '/', 'a//b'].map(cleaned)).toEqual(['plugins', 'plugins/x', '', 'a/b'])
})
test('the folders come first, and the numbers in their order', () =>
  expect(sorted([file('r.10.mca'), file('Zebra', true), file('r.9.mca'), file('água.txt'), file('world', true)]).map(one => one.name)).toEqual(['world', 'Zebra', 'água.txt', 'r.9.mca', 'r.10.mca']))
test("what can't be a name", () => {
  const files = [file('a.yml')]
  expect(['', 'a/b', '..', 'a.yml'].map(name => !!mistakeIn(name, files))).toEqual([true, true, true, true])
  expect([mistakeIn('b.yml', files), mistakeIn('a.yml', files, 'a.yml')]).toEqual(['', ''])
})
