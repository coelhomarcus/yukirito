import {expect, test} from 'bun:test'
import type {Server} from '../api/types'
import {briefly, playersOf, playing} from './playing'

const server = (change: Partial<Server>) => ({state: 'ON', ...change}) as Server

test('the people of a proxy are in the servers behind it', () => {
  expect(playersOf([server({proxy: true}), server({players: 3}), server({players: 2}), server({state: 'OFF'})])).toEqual({count: 5, unknown: false})
  expect(playersOf([server({}), server({players: 2})])).toEqual({count: 2, unknown: true})
})
test('what is not known is not said', () => {
  expect([server({players: 3, most: 20}), server({players: 0, most: 20}), server({}), server({state: 'OFF', players: 1})].map(playing)).toEqual(['3 de 20 jogando', 'Ninguém jogando', undefined, undefined])
})
test('the reason of a crash goes on a phrase, without the advice', () => {
  expect(briefly('Faltou memória RAM: aumente em Configurações, Memória RAM.')).toBe('faltou memória RAM')
  expect(briefly('A porta já está em uso.')).toBe('a porta já está em uso')
})
