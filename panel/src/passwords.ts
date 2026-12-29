import {pbkdf2, randomBytes, timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'

// Passwords are kept as PBKDF2 with what is needed to check them: iterations:salt:hash.

const ITERATIONS = 600_000, LENGTH = 32

const derive = (password: string, salt: Buffer, iterations: number) => promisify(pbkdf2)(password, salt, iterations, LENGTH, 'sha256')

export async function hash(password: string) {
  const salt = randomBytes(16)
  return `${ITERATIONS}:${salt.toString('base64')}:${(await derive(password, salt, ITERATIONS)).toString('base64')}`
}

/** Checked when there is no such user, so that the answer takes as long. */
const NOBODY = hash('ninguém tem esta senha')

/** @param kept undefined if the user does not exist */
export async function matches(password: string, kept?: string) {
  const [iterations, salt, right] = (kept ?? await NOBODY).split(':') as [string, string, string]
  const same = timingSafeEqual(await derive(password, Buffer.from(salt, 'base64'), Number(iterations)), Buffer.from(right, 'base64'))
  return same && kept !== undefined
}
