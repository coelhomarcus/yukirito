import {createHmac, randomBytes} from 'node:crypto'

// The 6 digits of authenticator apps, new every 30 seconds (RFC 6238).

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export const newSecret = () => Array.from(randomBytes(32), byte => BASE32[byte & 31]).join('')

export function code(secret: string, step: number) {
  const moment = Buffer.alloc(8)
  moment.writeBigInt64BE(BigInt(step))
  const hash = createHmac('sha1', decode(secret)).update(moment).digest()
  return String((hash.readUInt32BE(hash[19]! & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

/**
 * @param last the step of the last code that was accepted, and does not count again
 * @return the step of the code, 0 if it is wrong. Clocks may be half a minute apart
 */
export function check(secret: string, given: string, last: number, millis: number) {
  const now = Math.floor(millis / 30_000)
  for (let step = now - 1; step <= now + 1; step++) if (step > last && code(secret, step) === given) return step
  return 0
}

/** What the QR code says to the app. */
export const link = (user: string, secret: string) => `otpauth://totp/Yukirito:${user}?secret=${secret}&issuer=Yukirito`

function decode(secret: string) {
  const bytes: number[] = []
  let buffer = 0, bits = 0
  for (const letter of secret) {
    buffer = (buffer << 5 | BASE32.indexOf(letter)) & 0xfff
    if ((bits += 5) >= 8) bytes.push(buffer >> (bits -= 8) & 255)
  }
  return Buffer.from(bytes)
}
