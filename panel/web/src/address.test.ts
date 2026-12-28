import {expect, test, vi} from 'vitest'

vi.stubGlobal('location', {hash: ''})
const {link, parse} = await import('./address')

test.each([['', 'servidor', ''], ['#', 'servidor', ''], ['#servidor/abc12345', 'servidor', 'abc12345'], ['#servidor/abc12345/arquivos/plugins/a.yml', 'servidor', 'abc12345/arquivos/plugins/a.yml'], ['#admin/atividade', 'admin', 'atividade'], ['#conta', 'conta', ''], ['#nada', 'servidor', '']])(
  '%s abre no lugar dele', (hash, page, path) => expect(parse(hash)).toEqual({page, path}))

test('a strange file name goes and comes back', () => {
  for (const name of ['a#b.txt', '100%.yml', 'com espaço', 'ação?.json', 'a&b=c+d']) expect(parse(link('servidor', 'abc12345/editar/pasta/' + name)).path).toBe('abc12345/editar/pasta/' + name)
})
