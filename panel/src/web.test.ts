import {afterAll, beforeAll, beforeEach, expect, spyOn, test} from 'bun:test'
import {Accounts} from './accounts'
import {Daemon} from './daemon'
import {PAGE, type Page} from './page'
import type {Account, Done, From, Kept, Search} from './store'
import {StoreError} from './store'
import {code} from './totp'
import {serve} from './web'

const PASSWORD = 'uma senha de teste', FILE = new Uint8Array(3 << 20).map((_, i) => i % 251)

/** The same as the tables, in memory. */
class Memory implements Kept {
  accounts: Account[] = []
  open = new Map<string, From & {account: number, id: number, seen: number}>()
  done: Done[] = []
  down = false

  async isEmpty() {
    if (this.down) throw new StoreError('desligado')
    return !this.accounts.length
  }
  async createFirst(username: string, password: string, secret: string, totpStep: number) {
    if (this.accounts.length) return false
    this.accounts.push({id: 1, username, password, secret, totpStep})
    return true
  }
  account = async (username: string) => this.accounts.find(one => one.username.toLowerCase() === username.toLowerCase())
  async ofSession(hash: string) {
    const session = this.open.get(hash), account = this.accounts.find(one => one.id === session?.account)
    return account && {account, seen: session!.seen}
  }
  async see(hash: string, from: From) { Object.assign(this.open.get(hash)!, from, {seen: Date.now()}) }
  sessions = async (account: number, hash: string) => [...this.open].filter(([, one]) => one.account === account).map(([key, {id, seen, ip, browser}]) => ({id, since: 0, seen, ip, browser, own: key === hash}))
  async useCode(id: number, step: number) {
    const account = this.accounts.find(one => one.id === id)!
    if (account.totpStep >= step) return false
    account.totpStep = step
    return true
  }
  async setPassword(id: number, password: string) { this.accounts.find(one => one.id === id)!.password = password }
  async setSecret(id: number, secret: string, totpStep: number) { Object.assign(this.accounts.find(one => one.id === id)!, {secret, totpStep}) }
  async addSession(hash: string, account: number, from: From) { this.open.set(hash, {...from, account, id: this.open.size + 1, seen: Date.now()}) }
  async endSession(hash: string) { this.open.delete(hash) }
  async endSessionOf(account: number, id: number) {
    const found = [...this.open].find(([, one]) => one.account === account && one.id === id)
    return !!found && this.open.delete(found[0])
  }
  async endOtherSessions(_: number, hash: string) { for (const other of this.open.keys()) if (other !== hash) this.open.delete(other) }
  async removeAccounts() { this.accounts = [] }
  async log(entry: Done) { this.done.push(entry) }
  entries = async ({kind}: Search, count: number) => this.done.map((one, i) => ({...one, id: i + 1, at: 0})).filter(one => !kind || one.kind === kind).reverse().slice(0, count)
}

const page: Page = {version: 'abc', files: new Map([
  [PAGE, {type: 'text/html', body: new TextEncoder().encode('<body data-nonce="{{nonce}}" data-version="{{version}}">')}],
  ['/assets/a.js', {type: 'text/javascript', body: new TextEncoder().encode('1'), small: Bun.gzipSync('1')}]
])}
const asked: {path: string, body: any}[] = []
/** What each path of the daemon answers, when it isn't {}. */
let answers: Record<string, (request: Request) => Response | Promise<Response>> = {}
const said = spyOn(console, 'log').mockImplementation(() => {}), wrong = spyOn(console, 'error').mockImplementation(() => {})

let store: Memory, web: Awaited<ReturnType<typeof serve>>, address: string, daemon: ReturnType<typeof Bun.serve>
beforeAll(() => {
  daemon = Bun.serve({port: 0, hostname: '127.0.0.1', async fetch(request) {
    const {pathname, search} = new URL(request.url), path = pathname.slice(1)
    if (request.headers.get('authorization') !== 'Bearer segredo') return Response.json({error: 'não'}, {status: 403})
    if (answers[path]) return answers[path](request)
    asked.push({path: path + search, body: await request.json()})
    return Response.json(path === 'state' ? {servers: [{id: 'abc12345', name: 'Sobrevivência'}]} : {})
  }})
})
beforeEach(async () => {
  web?.stop()
  store = new Memory()
  asked.length = 0
  answers = {}
  web = await serve(page, new Accounts(store), store, new Daemon(daemon.url.origin, 'segredo'), '127.0.0.1', 0)
  address = 'http://127.0.0.1:' + web.port
})
afterAll(() => {
  web.stop()
  daemon.stop(true)
  said.mockRestore()
  wrong.mockRestore()
})

const post = (path: string, body: unknown = {}, headers: Record<string, string> = {}) => fetch(`${address}/api/${path}`, {method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: {'X-Yukirito': '1', ...headers}})
const step = () => Math.floor(Date.now() / 30_000)

/** Creates the account as a person does. @return the cookie, and the secret of the app */
async function enter() {
  expect(await (await post('session')).json()).toEqual({stage: 'setup'})
  const setup = /código: ([A-Z2-7-]{14})$/.exec(said.mock.calls.at(-1)![0])![1]
  const {secret, qr} = await (await post('setup', {code: setup, user: 'maria', password: PASSWORD})).json()
  expect(qr).toStartWith('<svg')
  const response = await post('confirm', {totp: code(secret, step() - 1)}), cookie = response.headers.get('set-cookie')!
  expect(cookie).toMatch(/^yukirito=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=604800$/)
  return {cookie: cookie.split(';')[0]!, secret: secret as string}
}

test('the first account is made with the code of the log, and only once', async () => {
  await post('session')
  expect((await post('setup', {code: 'AAAA-AAAA-AAAA', user: 'maria', password: PASSWORD})).status).toBe(403)
  const {cookie} = await enter()
  expect(await (await post('session', {}, {Cookie: cookie})).json()).toEqual({stage: 'in', user: 'maria'})
  expect(await (await post('session')).json()).toEqual({stage: 'login'})
  expect((await post('setup', {code: 'AAAA-AAAA-AAAA', user: 'outra', password: PASSWORD})).status).toBe(409)
  expect(store.accounts[0]!.password).not.toContain(PASSWORD)
  expect([...store.open.keys()].join()).not.toContain(cookie.split('=')[1]!)
})
test('coming in takes the password and a code that was never used', async () => {
  const {secret} = await enter(), login = (password: string, totp: string) => post('login', {user: 'Maria', password, totp})
  expect((await login('outra senha', code(secret, step()))).status).toBe(403)
  expect((await login(PASSWORD, code(secret, step() - 1))).status).toBe(403)
  expect((await login(PASSWORD, code(secret, step()))).status).toBe(200)
  expect((await login(PASSWORD, code(secret, step()))).status).toBe(403)
  expect(store.done.map(one => one.action)).toEqual(['Criou a conta', 'Não conseguiu entrar', 'Não conseguiu entrar', 'Entrou', 'Não conseguiu entrar'])
})
test('the same code sent many times at once only counts for one', async () => {
  const {secret} = await enter(), totp = code(secret, step())
  const statuses = await Promise.all(Array.from({length: 5}, () => post('login', {user: 'maria', password: PASSWORD, totp})))
  expect(statuses.filter(one => one.status === 200)).toHaveLength(1)
})
test('who fails 10 times waits, even with the right password', async () => {
  const {secret} = await enter()
  for (let i = 0; i < 10; i++) expect((await post('login', {user: 'maria', password: 'errada', totp: '0'})).status).toBe(403)
  expect((await post('login', {user: 'maria', password: PASSWORD, totp: code(secret, step())})).status).toBe(429)
}, 20_000)
test('another password puts the others out, and leaving ends the session', async () => {
  const {cookie, secret} = await enter()
  const other = (await post('login', {user: 'maria', password: PASSWORD, totp: code(secret, step())})).headers.get('set-cookie')!.split(';')[0]!
  expect((await post('password', {current: 'errada', next: 'uma outra senha'}, {Cookie: cookie})).status).toBe(403)
  expect((await post('password', {current: PASSWORD, next: 'maria 12345'}, {Cookie: cookie})).status).toBe(400)
  expect((await post('password', {current: PASSWORD, next: 'uma outra senha'}, {Cookie: cookie})).status).toBe(200)
  expect([(await post('state', {}, {Cookie: other})).status, (await post('state', {}, {Cookie: cookie})).status]).toEqual([401, 200])
  expect((await post('logout', {}, {Cookie: cookie})).headers.get('set-cookie')).toContain('Max-Age=0')
  expect((await post('state', {}, {Cookie: cookie})).status).toBe(401)
})

test('the sessions are shown without what opens them, and each one can be ended', async () => {
  const {cookie, secret} = await enter(), as = {Cookie: cookie}
  const phone = {'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'}
  const other = (await post('login', {user: 'maria', password: PASSWORD, totp: code(secret, step())}, phone)).headers.get('set-cookie')!.split(';')[0]!
  const answer = await (await post('sessions', {}, as)).json()
  expect(answer.sessions.map((one: any) => [one.id, one.own, Object.keys(one).sort().join()])).toEqual([[1, true, 'browser,id,ip,own,seen,since'], [2, false, 'browser,id,ip,own,seen,since']])
  expect(answer.sessions[1].browser).toBe('Safari no iPhone')
  for (const [id, status] of [['a', 400], [9, 404], [2, 200]] as const) expect((await post('endsession', {id}, as)).status).toBe(status)
  expect([(await post('state', {}, {Cookie: other})).status, (await post('state', {}, as)).status]).toEqual([401, 200])
  store.open.values().next().value!.seen = 0
  await post('state', {}, {...as, ...phone})
  expect(store.open.values().next().value!.browser).toBe('Safari no iPhone')
})
test('the app is changed with the password, and only after its first code', async () => {
  const {cookie, secret} = await enter(), as = {Cookie: cookie}
  expect((await post('confirmapp', {totp: '000000'}, as)).status).toBe(409)
  expect((await post('newapp', {current: 'errada'}, as)).status).toBe(403)
  expect((await post('newapp', {current: PASSWORD})).status).toBe(401)
  const fresh = await (await post('newapp', {current: PASSWORD}, as)).json()
  expect(fresh.qr).toStartWith('<svg')
  expect((await post('confirmapp', {totp: code(secret, step())}, as)).status).toBe(403)
  const other = (await post('login', {user: 'maria', password: PASSWORD, totp: code(secret, step())})).headers.get('set-cookie')!.split(';')[0]!
  expect((await post('confirmapp', {totp: code(fresh.secret, step() - 1)}, as)).status).toBe(200)
  expect([(await post('state', {}, {Cookie: other})).status, (await post('state', {}, as)).status]).toEqual([401, 200])
  expect((await post('confirmapp', {totp: code(fresh.secret, step())}, as)).status).toBe(409)
  expect((await post('login', {user: 'maria', password: PASSWORD, totp: code(secret, step() + 1)})).status).toBe(403)
  expect((await post('login', {user: 'maria', password: PASSWORD, totp: code(fresh.secret, step())})).status).toBe(200)
})

test('nobody gets in without a session, nor from another site', async () => {
  const {cookie} = await enter()
  expect((await post('state')).status).toBe(401)
  expect((await post('state', {}, {Cookie: 'yukirito=' + 'a'.repeat(43)})).status).toBe(401)
  expect((await fetch(address + '/api/state', {method: 'POST', body: '{}', headers: {Cookie: cookie}})).status).toBe(403)
  expect((await fetch(address + '/api/state', {headers: {Cookie: cookie, 'X-Yukirito': '1'}})).status).toBe(403)
  for (const Origin of ['https://example.com', 'null', address + '1']) expect((await post('state', {}, {Cookie: cookie, Origin})).status).toBe(403)
  expect((await post('state', {}, {Cookie: cookie, Origin: address})).status).toBe(200)
  expect(asked.map(one => one.path)).toEqual(['state'])
})
test('what is not a route is refused, also the names that every object has', async () => {
  const {cookie} = await enter()
  for (const path of ['nada', 'constructor', '__proto__', 'toString', '', 'state/']) expect((await post(path, {}, {Cookie: cookie})).status).toBe(404)
})
test('a request that is too large or makes no sense is refused', async () => {
  const {cookie} = await enter()
  expect((await post('session', {text: 'a'.repeat(17 << 10)})).status).toBe(413)
  expect((await post('save', {text: 'a'.repeat(6 << 20)}, {Cookie: cookie})).status).toBe(413)
  expect((await post('save', {server: 'abc12345', path: 'a', text: 'a'.repeat(4 << 20)}, {Cookie: cookie})).status).toBe(200)
  for (const body of ['', '{', '[]', 'null', '1']) expect((await post('state', body, {Cookie: cookie})).status).toBe(400)
  for (const [path, body] of [['command', {server: 'abc12345'}], ['erase', {server: 'abc12345', paths: 'a'}], ['log', {before: 'a', search: '', kind: '', server: ''}], ['log', {before: 0, search: '', kind: 'nada', server: ''}], ['power', {server: 'abc12345', action: 'constructor'}]] as const) {
    expect((await post(path, body, {Cookie: cookie})).status).toBe(400)
  }
  expect(asked.map(one => one.path)).toEqual(['save', 'state'])
})
test('out of this machine it only opens by HTTPS, and the cookie says it', async () => {
  const outside = {'X-Forwarded-For': '198.51.100.9, 203.0.113.7'}
  expect((await fetch(address, {headers: outside})).status).toBe(403)
  expect((await fetch(address, {headers: {...outside, 'X-Forwarded-Proto': 'https'}})).headers.get('strict-transport-security')).toBe('max-age=31536000')
  const {cookie} = await enter()
  expect((await post('logout', {}, {...outside, 'X-Forwarded-Proto': 'https', Cookie: cookie})).headers.get('set-cookie')).toEndWith('; Secure')
  await post('login', {user: '<b>', password: 'a', totp: '1'}, {...outside, 'X-Forwarded-Proto': 'https'})
  expect(store.done.at(-1)).toMatchObject({user: '?', ip: '203.0.113.7'})
})
test('what is done is written down, with the name of the server and only if it worked', async () => {
  const {cookie} = await enter(), server = 'abc12345', act = (path: string, body: object) => post(path, {server, ...body}, {Cookie: cookie})
  await act('command', {text: ' say oi\nop eu '})
  await act('erase', {paths: ['a', 'b', 'c', 'd', 'e']})
  await act('change', {memory: 2048, environment: {TOKEN: 'segredo'}})
  await act('power', {action: 'restart', after: 60})
  answers.power = () => Response.json({error: 'Não cabe na memória RAM.'}, {status: 400})
  expect((await act('power', {action: 'start'})).status).toBe(400)
  answers.save = () => Response.json({error: 'O disco encheu.'}, {status: 400})
  const refused = await act('save', {path: 'a.txt', text: ''})
  expect([refused.status, await refused.json()]).toEqual([400, {error: 'O disco encheu.'}])
  expect(store.done.slice(1).map(({user, kind, action, detail, name}) => [user, kind, action, detail, name])).toEqual([
    ['maria', 'comando', 'Comando', 'say oi op eu', 'Sobrevivência'],
    ['maria', 'arquivo', 'Apagou', 'a, b, c e mais 2', 'Sobrevivência'],
    ['maria', 'servidor', 'Mudou a configuração', 'memória RAM, variáveis', 'Sobrevivência'],
    ['maria', 'servidor', 'Mandou reiniciar com aviso', 'em 60 segundos', 'Sobrevivência']
  ])
})
test('a server is only erased with its name', async () => {
  const {cookie} = await enter()
  expect((await post('delete', {server: 'abc12345', name: 'outro'}, {Cookie: cookie})).status).toBe(400)
  expect((await post('delete', {server: 'abc12345', name: 'Sobrevivência'}, {Cookie: cookie})).status).toBe(200)
  expect(asked.filter(one => one.path === 'delete')).toHaveLength(1)
})
test('the daemon knows who accepted the EULA by the session, and not by the page', async () => {
  const {cookie} = await enter()
  await post('eula', {server: 'abc12345', user: 'outra'}, {Cookie: cookie})
  expect(asked[0]).toEqual({path: 'eula', body: {server: 'abc12345', user: 'maria'}})
})
test('a daemon or a database that is off is said, and nothing else', async () => {
  const {cookie} = await enter(), usage = () => post('usage', {}, {Cookie: cookie}).then(async one => [one.status, (await one.json()).error])
  answers.usage = () => new Response('<html>')
  expect(await usage()).toEqual([502, 'O daemon respondeu algo que o painel não entende. As versões dos dois são as mesmas?'])
  answers.usage = () => new Response('', {status: 403})
  expect((await usage())[1]).toContain('DAEMON_TOKEN')
  store.down = true
  expect((await post('session')).status).toBe(503)
})

test('a file goes to the daemon as it came, and is written down when it is whole', async () => {
  const {cookie} = await enter(), got: [string, number | bigint, string | null][] = []
  let whole = false
  answers.upload = async request => {
    got.push([new URL(request.url).search, Bun.hash(await request.arrayBuffer()), request.headers.get('content-length')])
    return Response.json({whole})
  }
  const send = (query: string) => fetch(`${address}/api/upload?${query}`, {method: 'POST', body: FILE, headers: {'X-Yukirito': '1', Cookie: cookie}})
  const place = '?server=abc12345&path=plugins%2Fa%26b%20(1).jar&id=aa&from=0&total=9'.replace('(', '%28').replace(')', '%29')
  expect((await send('server=abc12345&path=plugins%2Fa%26b+(1).jar&id=aa&from=0&total=9&evil=1')).status).toBe(200)
  expect(got).toEqual([[place, Bun.hash(FILE), String(FILE.length)]])
  expect(store.done).toHaveLength(1)
  whole = true
  await send('server=abc12345&path=a.jar&id=aa&from=0&total=9')
  await send('id=aa&from=0&total=9')
  expect(store.done.slice(1).map(one => [one.action, one.detail])).toEqual([['Enviou', 'a.jar']])
  await send('import=1&id=aa&from=0&total=9&evil=1')
  expect(got.at(-1)![0]).toBe('?import=1&id=aa&from=0&total=9')
  expect(store.done.slice(1)).toHaveLength(1)
  expect((await send('server=abc12345&id=aa')).status).toBe(400)
  expect((await fetch(address + '/api/upload?id=aa&from=0&total=9', {method: 'POST', body: FILE, headers: {'X-Yukirito': '1'}})).status).toBe(401)
})
test('a download says its size and its name', async () => {
  const {cookie} = await enter(), get = (query: string, headers: Record<string, string> = {Cookie: cookie}) => fetch(`${address}/download?${query}`, {headers})
  answers.download = () => new Response(FILE)
  const response = await get('server=abc12345&path=mundo/a%C3%A7%C3%A3o (1).dat')
  expect([response.headers.get('content-length'), response.headers.get('content-disposition')]).toEqual([String(FILE.length), "attachment; filename*=UTF-8''a%C3%A7%C3%A3o%20%281%29.dat"])
  expect(Bun.hash(await response.arrayBuffer())).toBe(Bun.hash(FILE))
  expect(store.done.at(-1)).toMatchObject({kind: 'arquivo', action: 'Baixou', detail: 'mundo/ação (1).dat', name: 'Sobrevivência'})
  expect((await get('server=abc12345&path=a', {})).status).toBe(401)
  expect((await get('server=abc12345')).status).toBe(400)
  answers.download = () => new Response('zip')
  expect((await get('server=abc12345&export=1')).headers.get('content-disposition')).toEndWith("''Sobreviv%C3%AAncia.zip")
  expect(store.done.at(-1)).toMatchObject({kind: 'servidor', action: 'Baixou o servidor exportado', detail: ''})
  answers.download = () => new Response(new Uint8Array())
  expect(await (await get('server=abc12345&path=vazio')).text()).toBe('')
  answers.download = () => Response.json({error: 'Este arquivo não existe.'}, {status: 400})
  const missing = await get('server=abc12345&path=nada')
  expect([missing.status, missing.headers.get('content-disposition'), await missing.text()]).toEqual([400, null, 'Este arquivo não existe.'])
})
test('a download that is cut in the middle fails, and never looks whole', async () => {
  const {cookie} = await enter()
  const cut = Bun.listen({hostname: '127.0.0.1', port: 0, socket: {data(socket, sent) {
    if (String(sent).startsWith('POST')) return void socket.end('HTTP/1.1 200 OK\r\nContent-Length: 14\r\n\r\n{"servers":[]}')
    socket.write('HTTP/1.1 200 OK\r\nContent-Length: 100000\r\n\r\n' + 'a'.repeat(5000))
    setTimeout(() => socket.end(), 50)
  }}})
  const other = await serve(page, new Accounts(store), store, new Daemon('http://127.0.0.1:' + cut.port, 'segredo'), '127.0.0.1', 0)
  const response = await fetch(`http://127.0.0.1:${other.port}/download?server=abc12345&path=a`, {headers: {Cookie: cookie}})
  expect([response.status, response.headers.get('content-length')]).toEqual([200, '100000'])
  expect(response.arrayBuffer()).rejects.toThrow()
  other.stop()
  cut.stop()
})

test('the page comes with a word of its own, and its files are kept by the browser', async () => {
  const [one, other] = [await fetch(address + '/servidor/abc12345'), await fetch(address)], text = await one.text(), nonce = /data-nonce="([^"]+)" data-version="abc"/.exec(text)![1]!
  expect(one.headers.get('content-security-policy')).toContain(`style-src 'self' 'nonce-${nonce}'`)
  expect(await other.text()).not.toContain(nonce)
  const file = await fetch(address + '/assets/a.js')
  expect([await file.text(), file.headers.get('content-encoding'), file.headers.get('cache-control')]).toEqual(['1', 'gzip', 'public, max-age=31536000, immutable'])
  expect(file.headers.get('content-security-policy')).toContain("script-src 'self'; style-src 'self'; ")
  for (const path of ['/nada', '/assets/', '/../package.json', '/%2e%2e/package.json']) expect((await fetch(address + path)).status).toBe(404)
})
