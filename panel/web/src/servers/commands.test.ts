import {expect, test} from 'bun:test'
import {commandsOf, complete, suggest, wantsNames} from './commands'

const paper = commandsOf({software: 'paper', version: '1.21.4'}, ['home', 'tps'])
const players = {online: ['Ana', 'Beto'], operators: ['Caio'], allowed: ['Duda'], banned: [{name: 'Edu', reason: '', by: '', at: 0}], seen: ['Ana', 'Fabi']}

test('a command is completed by how it begins', () => {
  expect(suggest(paper, 'whi')).toEqual(['whitelist'])
  expect(suggest(paper, '/whi')).toEqual(['whitelist'])
  expect(suggest(paper, 'ho')).toEqual(['home'])
  expect(suggest(paper, 'tp')).toEqual(['tp', 'tps'])
  expect(suggest(paper, '')).toEqual([])
  expect(suggest(paper, 'reload')).toEqual([])
})
test('and so is what comes after it', () => {
  expect(suggest(paper, 'time ')).toEqual(['set', 'add', 'query'])
  expect(suggest(paper, 'time set n')).toEqual(['noon', 'night'])
  expect(suggest(paper, 'time add ')).toEqual([])
  expect(suggest(paper, 'gamemode creative ', players)).toEqual(['Ana', 'Beto', '@a'])
  expect(suggest(paper, 'gamemode nada ', players)).toEqual([])
  expect(suggest(paper, 'whitelist remove ', players)).toEqual(['Duda'])
  expect(suggest(paper, 'whitelist add ', players)).toEqual(['Ana', 'Beto', 'Fabi'])
  expect(suggest(paper, 'pardon e', players)).toEqual(['Edu'])
  expect(suggest(paper, 'say Oi ', players)).toEqual([])
})
test('who is playing is only asked for when a name comes', () => {
  expect(wantsNames(paper, 'kick ')).toBe(true)
  expect(wantsNames(paper, 'kick')).toBe(false)
  expect(wantsNames(paper, 'say ')).toBe(false)
})
test('an old version and a proxy have their own', () => {
  const old = commandsOf({software: 'vanilla', version: '1.8.8'})
  expect(suggest(old, 'data')).toEqual([])
  expect(suggest(old, 'tps')).toEqual([])
  expect(suggest(commandsOf({software: 'vanilla', version: '26.1'}), 'data')).toEqual(['data', 'datapack'])
  expect(suggest(commandsOf({software: 'velocity', version: '3.4.0', proxy: true}), 'v')).toEqual(['velocity'])
})
test('only the last word changes', () => {
  expect(complete('/whi', 'whitelist')).toBe('/whitelist')
  expect(complete('time set n', 'night')).toBe('time set night')
})
