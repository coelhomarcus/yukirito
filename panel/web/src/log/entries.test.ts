import {expect, test} from 'bun:test'
import type {LogEntry} from '../api/types'
import {did, join} from './entries'

const entry = (id: number, action = 'Entrou'): LogEntry => ({id, kind: '', at: 0, user: 'a', action, detail: '', server: '', name: '', ip: ''})
const page = (ids: number[], more: boolean) => ({entries: ids.map(id => entry(id)), more}), ids = (joined: {entries: LogEntry[]}) => joined.entries.map(one => one.id)

test('the new page goes on top of what was already open', () => {
  const joined = join(page([9, 8, 7, 6, 5, 4], false), page([10, 9, 8], true))
  expect(ids(joined)).toEqual([10, 9, 8, 7, 6, 5, 4])
  expect(joined.more).toBe(false)
})

test('with a gap in the middle, the old ones leave', () => {
  const joined = join(page([5, 4, 3], false), page([10, 9, 8], true))
  expect(ids(joined)).toEqual([10, 9, 8])
  expect(joined.more).toBe(true)
})

test('with nothing before, or all in one page, the new one counts', () => {
  expect(join(undefined, page([3, 2], true))).toEqual(page([3, 2], true))
  expect(ids(join(page([3, 2, 1], true), page([4, 3], false)))).toEqual([4, 3])
})

test('the actions in words', () => {
  expect(did(entry(1, 'Comando'))).toBe('digitou')
})
