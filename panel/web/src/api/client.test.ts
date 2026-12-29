import {afterAll, beforeEach, expect, test} from 'bun:test'
import {uploadServer} from './client'

const PIECE = 8 << 20, real = globalThis.fetch, FILE = new File([new Uint8Array(PIECE * 2 + 5).map((_, i) => i % 251)], 'antigo.zip')
/** What the daemon has, as `Transfers` does it, and what happens to each piece that arrives. */
let had: Uint8Array[], whole: boolean, asked: string[], sizes: number[], fate: ('fine' | 'lost' | 'cut' | 'refused')[]
const size = () => had.reduce((sum, one) => sum + one.length, 0)

beforeEach(() => {
  had = []
  whole = false
  asked = []
  sizes = []
  fate = []
  globalThis.fetch = (async (address: string, {body}: {body: Blob | string}) => {
    const url = new URL(address, 'http://painel'), path = url.pathname.slice('/api/'.length)
    asked.push(path + (path === 'upload' ? ' ' + url.searchParams.get('from') : ''))
    if (path === 'uploaded') return Response.json({size: whole ? 0 : size(), ...whole && {done: {whole, brought: {id: 'a'}}}})
    const now = fate.shift() || 'fine'
    if (now === 'refused') return Response.json({error: 'Este servidor é do Quilt, que o painel não instala.'}, {status: 400})
    if (now === 'cut') throw TypeError('Failed to fetch')
    if (Number(url.searchParams.get('from')) !== size()) return Response.json({error: 'O envio se perdeu no meio.'}, {status: 400})
    expect(url.searchParams.get('import')).toBe('1')
    const piece = new Uint8Array(await (body as Blob).arrayBuffer())
    sizes.push(piece.length)
    had.push(piece)
    whole = size() === FILE.size
    if (now === 'lost') throw TypeError('Failed to fetch')
    return Response.json({whole, ...whole && {brought: {id: 'a'}}})
  }) as unknown as typeof fetch
})
afterAll(() => { globalThis.fetch = real })

const send = (sent = (_: number, __?: boolean) => {}, control = new AbortController()) => uploadServer(FILE, 'abcdef0123456789', sent, control.signal)
const same = async () => expect(Bun.hash(await new Blob(had as BlobPart[]).arrayBuffer())).toBe(Bun.hash(await FILE.arrayBuffer()))

test('it goes in small pieces, one after the other', async () => {
  expect(await send()).toMatchObject({id: 'a'})
  expect(asked).toEqual(['uploaded', 'upload 0', `upload ${PIECE}`, `upload ${PIECE * 2}`])
  expect(sizes).toEqual([PIECE, PIECE, 5])
  await same()
})
test('a piece that arrived and whose answer was lost is not sent again', async () => {
  fate = ['fine', 'lost']
  const seen: (boolean | undefined)[] = []
  expect(await send((_, waiting) => seen.push(waiting))).toMatchObject({id: 'a'})
  expect(asked).toEqual(['uploaded', 'upload 0', `upload ${PIECE}`, 'uploaded', `upload ${PIECE * 2}`])
  expect(seen).toContain(true)
  await same()
})
test('the answer to the last one is asked again', async () => {
  fate = ['fine', 'fine', 'lost']
  expect(await send()).toMatchObject({id: 'a'})
  expect(asked.at(-1)).toBe('uploaded')
  await same()
})
test('one that was cut comes again, from what is there', async () => {
  fate = ['fine', 'cut', 'cut']
  await send()
  expect(asked).toEqual(['uploaded', 'upload 0', `upload ${PIECE}`, 'uploaded', `upload ${PIECE}`, 'uploaded', `upload ${PIECE}`, `upload ${PIECE * 2}`])
  await same()
}, 10_000)
test('what was sent before the page was closed stays', async () => {
  had = [new Uint8Array(await FILE.slice(0, PIECE).arrayBuffer())]
  await send()
  expect(asked).toEqual(['uploaded', `upload ${PIECE}`, `upload ${PIECE * 2}`])
  await same()
})
test('a refusal is final, and giving up is at once', async () => {
  fate = ['refused']
  expect(send()).rejects.toThrow('Quilt')
  await Bun.sleep(20)
  expect(asked).toEqual(['uploaded', 'upload 0'])
  fate = ['cut']
  const control = new AbortController(), given = send(undefined, control)
  given.catch(() => {})
  await Bun.sleep(20)
  control.abort()
  expect(given).rejects.toThrow()
})
