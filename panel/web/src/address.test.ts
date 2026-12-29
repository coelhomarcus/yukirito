import {expect, test} from 'bun:test'
import {matchPath} from 'react-router'
import {moved, repositoryPath, serverPath} from './address'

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
test('a repository is found by its name or by any address of it', () => {
  for (const given of ['dono/minha.rede', ' https://github.com/dono/minha.rede ', 'github.com/dono/minha.rede.git', 'https://www.github.com/dono/minha.rede/tree/main/servers', 'https://github.com/dono/minha.rede?tab=readme']) expect(repositoryPath(given)).toBe('/github/dono/minha.rede')
  expect(['', 'dono', 'https://gitlab.com/dono/rede', 'dono/com espaço', 'https://github.com/dono'].map(repositoryPath)).toEqual([undefined, undefined, undefined, undefined, undefined])
})
