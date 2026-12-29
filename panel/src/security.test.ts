import {expect, test} from 'bun:test'
import {Attempts} from './attempts'
import {hash, matches} from './passwords'
import {svg} from './qr'
import {check, code, newSecret} from './totp'
import {turns} from './turns'

/** "12345678901234567890", from the examples of RFC 6238. */
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

test('codes are the ones of the standard', () => {
  expect([59, 1111111109, 1234567890, 20000000000].map(second => code(SECRET, Math.floor(second / 30)))).toEqual(['287082', '081804', '005924', '353130'])
  expect(newSecret()).toMatch(/^[A-Z2-7]{32}$/)
})
test('a code counts once and not for long', () => {
  const now = 1234567890_000, step = Math.floor(now / 30_000)
  expect(check(SECRET, '005924', 0, now)).toBe(step)
  expect(check(SECRET, '005924', 0, now + 30_000)).toBe(step)
  expect(check(SECRET, '005924', 0, now + 60_000)).toBe(0)
  expect(check(SECRET, '005924', step, now)).toBe(0)
  expect(check(SECRET, '', 0, now)).toBe(0)
})
test('a password is kept without being written', async () => {
  const kept = await hash('porco rosa na lama')
  expect(kept).toMatch(/^600000:[\w+/=]{24}:[\w+/=]{44}$/)
  expect(kept).not.toBe(await hash('porco rosa na lama'))
  expect([await matches('porco rosa na lama', kept), await matches('porco rosa na grama', kept), await matches('', kept), await matches('ninguém tem esta senha')]).toEqual([true, false, false, false])
})
/** The accounts of before the panel was in TypeScript have passwords like this one. */
test('a password kept by the panel of before is still accepted', async () => {
  expect(await matches('porco rosa ção €', '600000:N8zqeTgy0CwdH4+RsTKwuQ==:mWjtgJsPW383QbpEPkSDhNUHHJGNUgVdwLGLmID7lvE=')).toBe(true)
})
test('who fails too often waits', () => {
  const attempts = new Attempts(3)
  for (let i = 0; i < 3; i++) {
    expect(attempts.isBlocked('a', 1000)).toBe(false)
    attempts.fail('a', 1000)
  }
  expect([attempts.isBlocked('a', 2000), attempts.isBlocked('b', 2000), attempts.isBlocked('a', 1001 + 15 * 60_000)]).toEqual([true, false, false])
})
test('the others wait in line, also when one fails', async () => {
  const few = turns(2)
  let now = 0, most = 0
  const work = (fails: boolean) => few(async () => {
    most = Math.max(most, ++now)
    await Bun.sleep(1)
    now--
    if (fails) throw Error('falhou')
  })
  const ended = await Promise.allSettled([true, false, true, false, false].map(work))
  expect([most, now, ended.filter(one => one.status === 'rejected').length]).toEqual([2, 0, 2])
})
test('a text too long for the QR code is refused, and not drawn wrong', () => {
  expect(svg('a'.repeat(213))).toStartWith('<svg')
  expect(() => svg('a'.repeat(214))).toThrow()
})
