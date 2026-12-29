import {expect, test} from 'bun:test'
import type {Server} from '../api/types'
import {memoryOf, networksOf, told} from './networks'

const server = (id: string, change: Partial<Server> = {}): Server => ({id, name: id, software: 'paper', program: 'Paper', version: '1.21.11', install: 'READY', state: 'ON', wanted: true, seconds: 1, memory: 100, limit: 200, port: 25565, ...change})
const proxy = (id: string, change: Partial<Server> = {}) => server(id, {software: 'velocity', proxy: true, ...change})
const from = (project: string) => ({origin: {project, name: 'Rede ' + project, version: 'v1'}})
const said = (servers: Server[]) => networksOf(servers).map(({id, name, servers}) => [id, name, servers.map(one => one.id).join(' ')])

test('from a repository, whatever order they came in', () => {
  expect(said([server('lobby', from('a')), proxy('porta', from('a')), server('solto'), server('outro', from('b'))])).toEqual([['a', 'Rede a', 'porta lobby']])
})

test('made by hand, by the file of the proxy', () => {
  expect(said([proxy('porta', {behind: ['lobby']}), server('lobby'), server('solto')])).toEqual([['porta', 'porta', 'porta lobby']])
  expect(said([proxy('porta', {...from('a'), behind: ['solto']}), server('lobby', from('a')), server('solto')])).toEqual([['a', 'Rede a', 'porta lobby solto']])
})

test('a proxy alone is a server like any other', () => {
  expect(said([proxy('porta'), server('lobby')])).toEqual([])
  expect(said([server('lobby', from('a')), server('jogo', from('a'))])).toEqual([])
})

test('a server is only in one network', () => {
  expect(said([proxy('um', {behind: ['lobby']}), proxy('dois', {behind: ['lobby']}), server('lobby')])).toEqual([['um', 'um', 'um lobby']])
  expect(said([proxy('um', from('a')), proxy('dois', from('a')), server('lobby', from('a'))])).toEqual([['a', 'Rede a', 'um dois lobby']])
})

test('how it is, with the one that is not well first', () => {
  const on = server('lobby'), off = server('teste', {state: 'OFF', wanted: false}), fallen = server('jogo', {state: 'OFF', wanted: false, problem: 'Caiu.'}), starting = server('sala', {state: 'STARTING'})
  expect(told([on, off])).toEqual(['on', '1 de 2 ligados'])
  expect(told([off, off])).toEqual(['off', 'Todos desligados'])
  expect(told([on, starting])).toEqual(['busy', 'sala: ligando'])
  expect(told([on, starting, starting])).toEqual(['busy', '2 ligando'])
  expect(told([on, starting, server('x', {state: 'STOPPING'})])).toEqual(['busy', '1 de 3 ligados'])
  expect(told([on, starting, fallen])).toEqual(['fail', 'jogo: não ficou ligado'])
  expect(told([on, fallen, fallen])).toEqual(['fail', '2 com problema'])
  expect(told([server('a', {state: 'LOST'}), server('b', {state: 'LOST'})])).toEqual(['fail', 'Sem resposta'])
})

test('the RAM is of those that are on', () => expect(memoryOf([server('a'), server('b', {state: 'OFF', memory: 0})])).toEqual({used: 100, limit: 200}))
