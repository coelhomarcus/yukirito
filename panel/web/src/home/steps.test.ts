import {expect, test} from 'bun:test'
import type {SentServer} from '../api/types'
import {asked, beginning, hasBackup, isSame, MEMORY, missing, openable, OTHER, readKept, REVIEW, stepsOf, WHAT, WHERE, WHO} from './steps'

const sent: SentServer = {id: 'abcdef0123456789', name: 'antigo', size: 1, left: 1, software: 'neoforge', version: '1.21.1', build: '21.1.211', like: '', mods: 2, modsOff: 1, plugins: 0, pluginsOff: 0, players: 7, memory: 6144, flags: '-XX:+UseG1GC', online: false, whitelist: false, allowed: 0, remote: true, operators: ['Ana'], port: 25570, voice: 24454}
const first = beginning(sent)

test('nothing delicate of what came is already chosen', () => {
  expect([first.amount, first.accounts, first.voice, first.port, first.operators, first.flags, first.eula, first.start]).toEqual(['', '', '', '', [], false, false, false])
  for (const step of [MEMORY, WHO, WHERE, REVIEW]) expect(missing(step, first, sent)).toBeString()
  expect(missing(WHAT, first, sent)).toBeUndefined()
})
test('the program and the version are asked when nobody can tell', () => {
  const unknown = {...sent, name: '', software: '', version: ''}, begun = beginning(unknown, 'Meu servidor.zip')
  expect(begun.name).toBe('Meu servidor')
  expect(missing(WHAT, begun, unknown)).toBe('Escolha o programa.')
  expect(missing(WHAT, {...begun, software: 'paper'}, unknown)).toBe('Escolha a versão.')
})
test('the RAM has to fit in the machine, whatever it was there', () => {
  const memory = (typed: string, whole?: number) => missing(MEMORY, {...first, amount: OTHER, typed}, sent, whole)
  expect([memory('dois'), memory('0,2'), memory('6', 8192), memory('6'), memory('6,5', 8192)].map(Boolean)).toEqual([true, true, false, false, true])
  expect(missing(MEMORY, {...first, amount: '2048'}, sent, 4096)).toBeUndefined()
})
test('a voice chat is only asked about when there is one', () => expect(missing(WHERE, first, {...sent, voice: undefined})).toBeUndefined())
test('what is asked is only what was chosen', () => {
  const chosen = {...first, amount: '4096', accounts: 'any' as const, operators: ['Ana'], voice: 'no' as const, eula: true}
  expect(asked(chosen, sent)).toEqual({name: 'antigo', software: 'neoforge', version: '1.21.1', memory: 4096, internal: false, eula: true, start: false, backup: true, brought: {id: sent.id, same: true, online: false, operators: ['Ana'], flags: false, voice: false}})
  expect(asked({...chosen, version: '1.21.4', port: '25566'}, sent)).toMatchObject({port: 25566, brought: {same: false}})
})
test('what only one exported from here has is asked too, and never comes by itself', () => {
  const task = {action: 'BACKUP' as const, text: '', pause: 0, warn: 0}, ours: SentServer = {...sent, voice: undefined, exported: true, extra: [{port: 8100, use: 'Mapa'}], variables: ['TOKEN'], schedules: [{name: 'Backup', minute: '0', hour: '5', day: '*', month: '*', week: '*', active: true, once: false, online: false, tasks: [task]}]}
  const begun = {...beginning(ours), amount: '2048'}
  expect([missing(MEMORY, begun, ours), missing(WHERE, begun, ours), missing(WHERE, {...begun, extra: 'no'}, ours)]).toEqual(['Escolha se as variáveis vêm junto.', 'Escolha se as portas extras são abertas.', 'Escolha se a agenda vem junto.'])
  const chosen = {...begun, variables: 'no' as const, extra: 'yes' as const, schedules: 'yes' as const}
  expect([missing(MEMORY, chosen, ours), missing(WHERE, chosen, ours)]).toEqual([undefined, undefined])
  expect(asked(chosen, ours)).toMatchObject({backup: false, brought: {schedules: true, extra: true, variables: false}})
  expect([hasBackup(chosen, ours), hasBackup({...chosen, schedules: 'no'}, ours)]).toEqual([true, false])
  expect([stepsOf(ours)[WHERE], stepsOf(sent)[WHERE]]).toEqual(['Endereço e agenda', 'Endereço'])
})
test('a proxy needs less RAM and has no EULA, and a jar of one\'s own has no version', () => {
  const proxy = {...sent, software: 'velocity', proxy: true}, begun = beginning(proxy)
  expect(missing(MEMORY, {...begun, amount: '256'}, proxy)).toBeUndefined()
  expect(missing(REVIEW, begun, proxy)).toBeUndefined()
  expect(asked({...begun, amount: '256'}, proxy).eula).toBeFalse()
  expect(missing(WHAT, {...first, software: 'custom', version: ''}, sent)).toBeUndefined()
})
test('a world never goes to an older version', () => {
  expect(openable(['1.21.4', '1.21.1', '1.20.1'], '1.21.1')).toEqual(['1.21.4', '1.21.1'])
  expect(openable(['1.21.4'], '24w01a')).toEqual(['1.21.4'])
})
test('an upload goes on only with the same file', () => {
  const file = {name: 'v2.zip', size: 10, lastModified: 5}, kept = readKept('{"id":"abcdef0123456789","name":"v2.zip","size":10,"at":5}')
  expect([isSame(kept, file), isSame(kept, {...file, size: 11}), isSame(undefined, file)]).toEqual([true, false, false])
  expect(['', 'null', '{', '{"id":"../x","name":"a","size":1,"at":1}', '5'].map(readKept)).toEqual([undefined, undefined, undefined, undefined, undefined])
})
