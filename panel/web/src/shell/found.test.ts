import {expect, test} from 'bun:test'
import {sift} from './found'

const all = [{name: 'Moderação'}, {name: 'Motivos', also: 'Moderação punição'}, {name: 'Reiniciar hg-1'}, {name: 'hg-1'}]
const names = (search: string) => sift(all, search).map(one => one.name)

test('finds without accents, with the name before the subject', () => {
  expect(names('moderacao')).toEqual(['Moderação', 'Motivos'])
  expect(names('PUNICAO')).toEqual(['Motivos'])
})
test('the words count in any order, and what starts with the search comes first', () => {
  expect(names('hg-1 rei')).toEqual(['Reiniciar hg-1'])
  expect(names('hg')).toEqual(['hg-1', 'Reiniciar hg-1'])
  expect(names('nada')).toEqual([])
  expect(names(' ')).toHaveLength(4)
})
