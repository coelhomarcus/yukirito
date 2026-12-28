import {expect, test} from 'bun:test'
import type {Players} from '../api/types'
import {everyone, inGroup} from './groups'

const players: Players = {online: ['Notch', 'jeb_'], operators: ['JEB_', 'Dinnerbone'], allowed: ['notch'], banned: [{name: 'Grumm', reason: '', by: '', at: 0}], seen: ['Notch', 'Alex', 'Grumm'], whitelist: false}

test('each person shows once, with all they are', () => {
  const {all, online, before, never} = everyone(players)
  expect(online.map(one => one.name)).toEqual(['Notch', 'jeb_'])
  expect(before.map(one => one.name)).toEqual(['Alex', 'Grumm'])
  expect(never.map(one => one.name)).toEqual(['Dinnerbone'])
  expect(all.length).toBe(5)
  expect(all.filter(inGroup.op).map(one => one.name)).toEqual(['jeb_', 'Dinnerbone'])
  expect(all.filter(inGroup.whitelist).map(one => one.name)).toEqual(['Notch'])
  expect(all.filter(inGroup.banidos).map(one => one.name)).toEqual(['Grumm'])
})
test('who was just kicked is no longer online, but has already joined', () => {
  const {online, before} = everyone(players, name => name === 'jeb_')
  expect([online.map(one => one.name), before.map(one => one.name)]).toEqual([['Notch'], ['jeb_', 'Alex', 'Grumm']])
})
