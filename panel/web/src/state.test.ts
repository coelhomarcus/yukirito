import {expect, test} from 'bun:test'
import type {Server} from './api/types'
import {addressOf, installing, whyDown, isRunning, kindOf, status} from './state'

const server = (change: Partial<Server> = {}): Server => ({id: 'abc12345', name: 'Sobrevivência', software: 'paper', program: 'Paper', version: '1.21.11', install: 'READY', state: 'ON', wanted: true, seconds: 1, memory: 1, limit: 2, port: 25565, ...change})

test('the state in words', () => {
  expect(status(server())).toEqual(['on', 'Ligado'])
  expect(status(server({outdated: true}))).toEqual(['on', 'Ligado, falta reiniciar'])
  expect(status(server({state: 'OFF'}))).toEqual(['fail', 'Caiu, vai ligar de novo'])
  expect(status(server({state: 'OFF', wanted: false}))).toEqual(['off', 'Desligado'])
  expect(status(server({state: 'OFF', wanted: false, problem: 'Caiu 4 vezes seguidas.'}))).toEqual(['fail', 'Não ficou ligado'])
  expect(status(server({state: 'OFF', wanted: false, install: 'INSTALLING'}))).toEqual(['busy', 'Instalando'])
  expect(status(server({state: 'OFF', wanted: false, install: 'FAILED'}))).toEqual(['fail', 'A instalação falhou'])
  expect(status(server({state: 'OFF', wanted: false, busy: 'Restaurando um backup'}))).toEqual(['busy', 'Restaurando um backup'])
  expect(status(server({state: 'LOST', install: 'INSTALLING'}))).toEqual(['fail', 'Sem resposta'])
})

test('one that is still to start counts as on', () => {
  expect([isRunning(server({state: 'OFF'})), isRunning(server({state: 'STOPPING', wanted: false})), isRunning(server({state: 'OFF', wanted: false}))]).toEqual([true, true, false])
})

test("a jar of one's own has no version", () => expect([kindOf(server()), kindOf(server({program: 'Jar próprio', version: ''}))]).toEqual(['Paper 1.21.11', 'Jar próprio']))

test('where the installation is', () => {
  const at = (progress?: {done: number, total: number, setup: boolean}) => installing({install: 'INSTALLING', progress})
  expect(at()?.value).toBe('Procurando o arquivo')
  expect(at({done: 3 << 20, total: 12 << 20, setup: false})).toEqual({name: 'Baixando', value: '3 MB', of: 'de 12 MB', part: 3 << 20, whole: 12 << 20})
  expect(at({done: 3 << 20, total: 0, setup: false})).toEqual({name: 'Baixando', value: '3 MB'})
  expect(at({done: 0, total: 0, setup: true})?.value).toBe('Rodando o instalador')
  expect(installing({install: 'READY'})).toBeUndefined()
  expect(installing({install: 'READY', busy: 'Fazendo algo'})).toBeUndefined()
  expect(installing({install: 'READY', busy: 'Atualizando o modpack', progress: {done: 1, total: 2, setup: false}})?.part).toBe(1)
})
test("why it isn't up", () => {
  expect(whyDown(server({install: 'FAILED', error: 'a soma é outra'}))).toBe('a soma é outra')
  expect(whyDown(server({state: 'OFF', problem: 'Faltou memória RAM.'}))).toBe('Faltou memória RAM.')
  expect(whyDown(server({state: 'ON', problem: 'antigo'}))).toBeUndefined()
})

test('the players get the address of the machine, not the domain of the panel', () => {
  const one = {port: 25565}
  expect(addressOf(one, '203.0.113.7', 'painel.example.com')).toBe('203.0.113.7:25565')
  expect(addressOf(one, undefined, 'painel.example.com')).toBe('painel.example.com:25565')
  expect([addressOf(one, '203.0.113.7', 'localhost'), addressOf(one, '203.0.113.7', '192.168.0.5'), addressOf(one, '203.0.113.7', '172.32.0.5')]).toEqual(['localhost:25565', '192.168.0.5:25565', '203.0.113.7:25565'])
  expect(addressOf({port: 25566, internal: true}, '203.0.113.7', 'painel.example.com')).toBe('127.0.0.1:25566')
})
