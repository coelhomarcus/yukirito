// Draws a text as a QR code: bytes, medium correction, versions 1 to 10 (up to 213 bytes), always with the first mask.

const CORRECTION = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5]

export function svg(text: string) {
  const {size, dark} = draw(new TextEncoder().encode(text)), side = size + 8
  let path = ''
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (dark[y * size + x]) path += `M${x + 4} ${y + 4}h1v1h-1z`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${side}v${side}H0z"/><path d="${path}"/></svg>`
}

function draw(text: Uint8Array) {
  let version = 1
  while (version <= 10 && dataLength(version) < text.length + (version < 10 ? 2 : 3)) version++
  if (version > 10) throw Error('texto longo demais')
  const size = version * 4 + 17, dark = new Uint8Array(size * size), fixed = new Uint8Array(size * size)
  drawPatterns(version, size, (x, y, black) => {
    dark[y * size + x] = Number(black)
    fixed[y * size + x] = 1
  })
  drawData(withCorrection(version, dataOf(version, text)), size, dark, fixed)
  return {size, dark}
}

/** How many modules hold data and correction. */
function rawModules(version: number) {
  let result = (16 * version + 128) * version + 64
  if (version >= 2) {
    const align = Math.floor(version / 7) + 2
    result -= (25 * align - 10) * align - 55
    if (version >= 7) result -= 36
  }
  return result
}

const rawLength = (version: number) => rawModules(version) >> 3
const dataLength = (version: number) => rawLength(version) - CORRECTION[version - 1]! * BLOCKS[version - 1]!

function dataOf(version: number, text: Uint8Array) {
  const data = new Uint8Array(dataLength(version))
  let at = 0
  const put = (value: number, bits: number) => {
    for (let i = bits - 1; i >= 0; i--, at++) data[at >> 3]! |= (value >> i & 1) << 7 - (at & 7)
  }
  put(4, 4)
  put(text.length, version < 10 ? 8 : 16)
  for (const byte of text) put(byte, 8)
  at += Math.min(4, data.length * 8 - at)
  for (let i = at + 7 >> 3, pad = 0xEC; i < data.length; i++, pad ^= 0xEC ^ 0x11) data[i] = pad
  return data
}

/** Splits the data in blocks, gives each its correction and weaves them together. */
function withCorrection(version: number, data: Uint8Array) {
  const blocks = BLOCKS[version - 1]!, correction = CORRECTION[version - 1]!, raw = rawLength(version)
  const shorts = blocks - raw % blocks, length = Math.floor(raw / blocks) - correction, by = divisor(correction)
  const parts: Uint8Array[] = []
  for (let i = 0, at = 0; i < blocks; i++) parts.push(data.subarray(at, at += length + (i < shorts ? 0 : 1)))
  const corrections = parts.map(part => remainder(part, by)), result = new Uint8Array(raw)
  let at = 0
  for (let i = 0; i <= length; i++) for (const part of parts) if (i < part.length) result[at++] = part[i]!
  for (let i = 0; i < correction; i++) for (const part of corrections) result[at++] = part[i]!
  return result
}

function divisor(degree: number) {
  const result = new Uint8Array(degree)
  result[degree - 1] = 1
  for (let i = 0, root = 1; i < degree; i++, root = multiply(root, 2)) {
    for (let j = 0; j < degree; j++) result[j] = multiply(result[j]!, root) ^ (result[j + 1] ?? 0)
  }
  return result
}

function remainder(data: Uint8Array, divisor: Uint8Array) {
  const result = new Uint8Array(divisor.length)
  for (const byte of data) {
    const factor = byte ^ result[0]!
    result.copyWithin(0, 1)
    result[result.length - 1] = 0
    for (let i = 0; i < result.length; i++) result[i]! ^= multiply(divisor[i]!, factor)
  }
  return result
}

function multiply(a: number, b: number) {
  let result = 0
  for (let i = 7; i >= 0; i--) {
    result = result << 1 ^ (result >>> 7) * 0x11D
    result ^= (b >>> i & 1) * a
  }
  return result
}

function drawPatterns(version: number, size: number, set: (x: number, y: number, black: boolean) => void) {
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0)
    set(i, 6, i % 2 === 0)
  }
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]] as const) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const distance = Math.max(Math.abs(dx), Math.abs(dy)), a = x + dx, b = y + dy
        if (a >= 0 && a < size && b >= 0 && b < size) set(a, b, distance !== 2 && distance !== 4)
      }
    }
  }
  if (version > 1) {
    const count = Math.floor(version / 7) + 2, step = count === 2 ? size - 13 : Math.floor((version * 4 + count * 2 + 1) / (count * 2 - 2)) * 2
    const places = [6, ...Array.from({length: count - 1}, (_, i) => size - 7 - step * (count - 2 - i))]
    places.forEach((x, i) => places.forEach((y, j) => {
      if (i === 0 && j === 0 || i === 0 && j === count - 1 || i === count - 1 && j === 0) return
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
    }))
  }
  const format = withRest(0, 10, 0x537) ^ 0x5412 //medium correction is 0, and so is the mask
  for (let i = 0; i <= 5; i++) set(8, i, bit(format, i))
  set(8, 7, bit(format, 6))
  set(8, 8, bit(format, 7))
  set(7, 8, bit(format, 8))
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(format, i))
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(format, i))
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(format, i))
  set(8, size - 8, true)
  if (version >= 7) {
    const bits = withRest(version, 12, 0x1F25)
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + i % 3, b = Math.floor(i / 3)
      set(a, b, bit(bits, i))
      set(b, a, bit(bits, i))
    }
  }
}

function withRest(data: number, bits: number, generator: number) {
  let rest = data
  for (let i = 0; i < bits; i++) rest = rest << 1 ^ (rest >>> bits - 1) * generator
  return data << bits | rest
}

const bit = (value: number, index: number) => (value >>> index & 1) !== 0

/** Up and down in columns of two, from the right, over everything that is not a pattern. */
function drawData(data: Uint8Array, size: number, dark: Uint8Array, fixed: Uint8Array) {
  let at = 0
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let row = 0; row < size; row++) {
      const y = (right + 1 & 2) === 0 ? size - 1 - row : row
      for (let x = right; x > right - 2; x--) {
        if (fixed[y * size + x]) continue
        const black = at < data.length * 8 && bit(data[at >> 3]!, 7 - (at & 7))
        at++
        dark[y * size + x] = Number(black !== ((x + y) % 2 === 0))
      }
    }
  }
}
