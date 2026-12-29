import {expect, test} from 'bun:test'
import {readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {read} from './database'
import {numbered, sum} from './migrations'

test('the address of any host works', () => {
  expect(read('postgres://yuki:a%40b+c%3A1@db.exemplo.com/jogo?sslmode=require&channel_binding=require')).toEqual({host: 'db.exemplo.com', port: 5432, user: 'yuki', password: 'a@b+c:1', name: 'jogo', ssl: 'require'})
  expect(read(' postgresql://yuki:x@banco:6543/jogo\n').port).toBe(6543)
})
test('an error never shows the password', () => {
  for (const address of ['postgresql://yuki:segredo%zz@host/jogo', 'mysql://yuki:segredo@host/jogo', 'postgresql://yuki:segredo@host', 'postgresql://yuki:segredo#1@host/jogo', '']) {
    expect(() => read(address)).toThrow(/^DATABASE_URL inválida(?!.*segredo)/)
  }
})
test('the migrations go in order, and two never have the same number', () => {
  expect([...numbered(['0002_b.sql', 'README.md', '0001_a.sql'])]).toEqual([[1, '0001_a.sql'], [2, '0002_b.sql']])
  for (const names of [['1_a.sql'], ['0001_a.sql', '0001_b.sql'], []]) expect(() => numbered(names)).toThrow()
})
/** The panel refuses to start with a file that isn't the one that was applied. */
test('a migration already applied never changes', async () => {
  const folder = join(import.meta.dir, '../migrations'), files = numbered(await readdir(folder))
  expect(sum(await Bun.file(join(folder, files.get(1)!)).text())).toBe('b7a71cc08c1676e962ae44f9ece9cced16efb62b55aa9893f28caa6afed463f9')
  expect(sum('a\r\nb')).toBe(sum('a\nb'))
})
