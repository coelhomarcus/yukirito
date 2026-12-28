import {expect, test} from 'bun:test'
import {matchPath} from 'react-router'
import {moved, serverPath} from './address'

test('a strange file name goes and comes back', () => {
  for (const name of ['a#b.txt', '100%.yml', '100%25.yml', 'com espaço', 'ação?.json', 'a&b=c+d', 'server.properties']) {
    const {pathname, search, hash} = new URL(serverPath('abc12345', 'arquivos/pasta/' + name), 'http://painel')
    expect([search, hash]).toEqual(['', ''])
    expect(matchPath('/servidor/:id/arquivos/*', pathname)?.params['*']?.split('/').map(decodeURIComponent).join('/')).toBe('pasta/' + name)
  }
})
test('the addresses with # lead to the new ones', () => {
  expect(['#servidor/abc12345/arquivos/a%23b', '#/servidor/abc12345', '#servidor', '#admin/atividade', '#conta'].map(moved)).toEqual(['/servidor/abc12345/arquivos/a%23b', '/servidor/abc12345', '/', '/admin/atividade', '/conta'])
  expect(['', '#', '#motd', '#//fora.com', '#contas'].map(moved)).toEqual([undefined, undefined, undefined, undefined, undefined])
})
