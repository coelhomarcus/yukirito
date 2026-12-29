import {randomBytes} from 'node:crypto'
import {createServer, type IncomingMessage, type OutgoingHttpHeaders, type ServerResponse} from 'node:http'
import type {AddressInfo} from 'node:net'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import type {Accounts} from './accounts'
import {browserOf} from './browsers'
import type {Daemon} from './daemon'
import {nameOf as fileOf, PAGE, type Page, policy} from './page'
import {Refusal} from './refusal'
import {Asked, OPEN, type Path, routesOf} from './routes'
import {type Kept, StoreError} from './store'

const COOKIE = 'yukirito', WEEK = 7 * 24 * 3600
/** Of what comes in a request. A stranger has no file to send. */
const LARGEST = 16 << 10, LARGEST_FILE = 5 << 20
const JSON_TYPE = 'application/json; charset=utf-8', TEXT = 'text/plain; charset=utf-8'

/**
 * The page and what it asks for. Traefik stands in front of it and does the HTTPS.
 * It is the server of node:http, and not Bun.serve, because that one doesn't say how large a file that only passes through here is.
 */
export function serve(page: Page, accounts: Accounts, store: Kept, daemon: Daemon, host: string, port: number) {
  const {routes, log, nameOf} = routesOf(accounts, store, daemon, page.version)

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const local = isLocal(request), [path = '/'] = request.url!.split('?', 1)
    response.setHeaders(new Map([['Content-Security-Policy', policy()], ['X-Content-Type-Options', 'nosniff'], ['Referrer-Policy', 'no-referrer'], ['Cache-Control', 'no-store']]))
    if (!local && request.headers['x-forwarded-proto'] !== 'https') return send(response, 403, TEXT, 'O painel só abre por HTTPS. Ative o HTTPS do domínio.')
    if (!local) response.setHeader('Strict-Transport-Security', 'max-age=31536000')
    if (path.startsWith('/api/')) return api(request, response, path.slice('/api/'.length), local)
    if (path === '/download') return download(request, response)
    return file(request, response, fileOf(path))
  }

  async function api(request: IncomingMessage, response: ServerResponse, path: string, local: boolean) {
    try {
      const upload = path === 'upload'
      if (!upload && !Object.hasOwn(routes, path)) throw new Refusal(404, 'Endereço desconhecido.')
      //other sites can neither send this header nor this method without being asked first, and nobody answers them
      if (request.method !== 'POST' || request.headers['x-yukirito'] === undefined || !isSameOrigin(request)) throw new Refusal(403, 'Pedido recusado.')
      const token = cookieOf(request), browser = browserOf(request.headers['user-agent']), who = await accounts.of(token, {ip: ipOf(request), browser})
      if (!who && !OPEN.has(path)) throw new Refusal(401, 'Sua sessão acabou. Entre de novo.')
      const asked = new Asked(path as Path, upload ? {} : await bodyOf(request, who ? LARGEST_FILE : LARGEST), ipOf(request), token, who, request.headers.origin, browser)
      const answer = upload ? await receive(asked, request) : await (routes[path as Path] as (asked: Asked) => Promise<object>)(asked)
      if (asked.session !== undefined) response.setHeader('Set-Cookie', `${COOKIE}=${asked.session}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${asked.session ? WEEK : 0}${local ? '' : '; Secure'}`)
      send(response, 200, JSON_TYPE, JSON.stringify(answer))
    } catch (e) {
      const {status, message} = refusalOf(e, path)
      leave(request, response)
      send(response, status, JSON_TYPE, JSON.stringify({error: message}))
    }
  }

  /** A large file, which only passes through here. */
  async function receive(asked: Asked, request: IncomingMessage) {
    const query = queryOf(request), server = query.get('server')
    if (request.headers['content-length'] === undefined) throw new Refusal(411, 'Falta o tamanho do arquivo.')
    //without a server, it is what one is created with, which is what is written down
    const to = server !== null ? ['server', 'path'] : query.has('import') ? ['import'] : []
    const answer = await daemon.send<{whole: boolean}>(only(query, ...to, 'id', 'from', 'total'), request)
    if (server !== null && answer.whole) await log(asked, 'arquivo', 'Enviou', query.get('path')!, server)
    return answer
  }

  /** For a link on the page. Only looks, so it needs no more than the cookie, which other sites cannot send. */
  async function download(request: IncomingMessage, response: ServerResponse) {
    let file: Response
    const gone = new AbortController()
    response.on('close', () => gone.abort())
    try {
      const token = cookieOf(request), who = await accounts.of(token, {ip: ipOf(request), browser: browserOf(request.headers['user-agent'])})
      if (!who) throw new Refusal(401, 'Sua sessão acabou. Entre de novo no painel.')
      if (request.method !== 'GET') throw new Refusal(403, 'Pedido recusado.')
      const query = queryOf(request), server = query.get('server'), kind = (['backup', 'players', 'export'] as const).find(one => query.has(one)) ?? 'path', what = query.get(kind)
      if (server === null || what === null) throw new Refusal(400, 'Pedido incompleto.')
      file = await daemon.open(only(query, 'server', kind), gone.signal)
      const named = async (end: string) => (await nameOf(server)).replaceAll('/', ' ') + end
      const path = kind === 'backup' ? what + '.zip' : kind === 'players' ? await named('.mrpack') : kind === 'export' ? await named('.zip') : what
      const [type, action, detail] = kind === 'backup' ? ['backup', 'Baixou o backup', what] as const : kind === 'players' ? ['arquivo', 'Baixou o pacote para quem joga', path] as const
        : kind === 'export' ? ['servidor', 'Baixou o servidor exportado', ''] as const : ['arquivo', 'Baixou', path] as const
      await log(new Asked('state', {}, ipOf(request), token, who), type, action, detail, server)
      response.writeHead(200, {
        'Content-Type': 'application/octet-stream', 'Content-Length': file.headers.get('content-length') ?? 0,
        'Content-Disposition': `attachment; filename*=UTF-8''${encode(path.slice(path.lastIndexOf('/') + 1))}`
      })
    } catch (e) {
      gone.abort()
      const {status, message} = refusalOf(e, 'download')
      return send(response, status, TEXT, message)
    }
    if (!file.body) response.end()
    else await pipeline(Readable.fromWeb(file.body as any), response).catch(() => response.destroy()) //cut in the middle, and the browser has to know
  }

  function file(request: IncomingMessage, response: ServerResponse, name: string) {
    const asset = page.files.get(name)
    if (!asset || request.method !== 'GET') return send(response, 404, TEXT, 'Página não encontrada.')
    if (name === PAGE) { //the editor writes its own styles, and proves with this word that it came with the page
      const nonce = randomBytes(18).toString('base64')
      return send(response, 200, asset.type + '; charset=utf-8', new TextDecoder().decode(asset.body).replace('{{nonce}}', nonce).replace('{{version}}', page.version), {'Content-Security-Policy': policy(`'self' 'nonce-${nonce}'`)})
    }
    const small = request.headers['accept-encoding']?.includes('gzip') ? asset.small : undefined
    send(response, 200, asset.type.startsWith('text/') ? asset.type + '; charset=utf-8' : asset.type, small ?? asset.body, {
      'Cache-Control': 'public, max-age=31536000, immutable', Vary: 'Accept-Encoding', ...small && {'Content-Encoding': 'gzip'} //another version has another name
    })
  }

  const server = createServer((request, response) => {
    handle(request, response).catch(e => {
      console.error(e)
      response.destroy()
    })
  })
  server.requestTimeout = 600_000 //a piece of a file, on a slow connection
  server.keepAliveTimeout = 120_000 //longer than Traefik's: it can't find closed a connection that it kept
  return new Promise<{port: number, stop: () => void}>((ready, fail) => {
    server.once('error', fail).listen(port, host, () => ready({port: (server.address() as AddressInfo).port, stop: () => {
      server.close()
      server.closeAllConnections()
    }}))
  })
}

/** What to answer when something isn't done. What isn't a refusal goes to the log. */
function refusalOf(e: unknown, path: string) {
  if (e instanceof Refusal) return e
  if (e instanceof StoreError) {
    console.error(`Erro no banco de dados em ${path}: ${e.message}`)
    return new Refusal(503, 'O banco de dados não respondeu. Tente de novo em instantes.')
  }
  console.error(e)
  return new Refusal(500, 'O painel falhou. O motivo está no log dele.')
}

/** What was still coming in the request isn't read, and the connection ends with the answer. */
function leave(request: IncomingMessage, response: ServerResponse) {
  if (request.complete) return
  response.setHeader('Connection', 'close')
  request.resume()
}

function send(response: ServerResponse, status: number, type: string, body: string | Uint8Array, headers: OutgoingHttpHeaders = {}) {
  if (response.destroyed) return
  response.writeHead(status, {'Content-Type': type, 'Content-Length': Buffer.byteLength(body), ...headers}).end(body)
}

async function bodyOf(request: IncomingMessage, most: number) {
  if (Number(request.headers['content-length']) > most) throw new Refusal(413, 'Pedido grande demais.')
  const parts: Buffer[] = []
  let size = 0
  for await (const part of request.iterator({destroyOnReturn: false})) {
    if ((size += part.length) > most) throw new Refusal(413, 'Pedido grande demais.')
    parts.push(part)
  }
  let body: unknown
  try {
    body = JSON.parse(Buffer.concat(parts).toString())
  } catch {
    throw new Refusal(400, 'Pedido inválido.')
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Refusal(400, 'Pedido inválido.')
  return body as any
}

const queryOf = (request: IncomingMessage) => new URLSearchParams(request.url!.split('?').slice(1).join('?'))

/** What goes on to the daemon, written again so that nothing else does. */
function only(query: URLSearchParams, ...names: string[]) {
  return names.map(name => {
    const value = query.get(name)
    if (value === null) throw new Refusal(400, 'Pedido incompleto.')
    return `${name}=${encode(value)}`
  }).join('&')
}

const encode = (text: string) => encodeURIComponent(text).replace(/[!'()*]/g, letter => '%' + letter.charCodeAt(0).toString(16).toUpperCase())

const cookieOf = (request: IncomingMessage) => request.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1)

/** Only somebody on this very machine: Traefik always says for whom it asks. */
const isLocal = (request: IncomingMessage) => /^(127\.|::1$|::ffff:127\.)/.test(request.socket.remoteAddress ?? '') && request.headers['x-forwarded-for'] === undefined

function isSameOrigin({headers: {origin, host}}: IncomingMessage) {
  if (origin === undefined) return true //not from a browser on another site, those always tell
  return host !== undefined && /^https?:\/\/(.+)$/i.exec(origin)?.[1]?.toLowerCase() === host.toLowerCase()
}

/** The last address is the one Traefik saw, the ones before it can be made up. */
function ipOf(request: IncomingMessage) {
  const forwarded = request.headers['x-forwarded-for']
  if (forwarded === undefined) return request.socket.remoteAddress ?? '?'
  const last = String(forwarded).split(',').at(-1)!.trim()
  return /^[0-9a-fA-F.:]{3,45}$/.test(last) ? last : '?'
}
