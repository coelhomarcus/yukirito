import type {Calls, Uploaded} from './types'

/** The longest wait for an answer. A connection that dropped silently can't hold the page. */
const PATIENCE = 45_000
/** Creating asks the program's source for the versions, and a big folder takes long to become a .zip. */
const SLOW: Partial<Record<keyof Calls, number>> = {create: 100_000, createproject: 100_000, moreproject: 100_000, preview: 70_000, absentproject: 70_000, repositories: 70_000, connectedgithub: 70_000, lookproject: 70_000, versions: 70_000, targets: 70_000, fates: 70_000, switch: 100_000, delete: 130_000, zip: 600_000, unzip: 600_000, copy: 600_000, erase: 120_000, changes: 70_000, playerpack: 190_000, settextures: 300_000}
/** An upload goes in pieces of this size: what is in front of the panel may refuse a huge request, as Cloudflare does above 100 MB. */
const PIECE = 8 << 20
/** For how long it tries again after the connection drops, and how long a single piece may take. */
const INSIST = 120_000, STUCK = 300_000
/** What is in front of the panel asks to wait: it isn't a refusal of the panel. */
const BUSY = [408, 429]

/** The session is over: who listens goes back to the screen to sign in. */
let ended = () => {}
export const onEnd = (listener: () => void) => { ended = listener }

export async function api<P extends keyof Calls>(path: P, body: Calls[P][0], signal?: AbortSignal): Promise<Calls[P][1]> {
  const late = AbortSignal.timeout(SLOW[path] ?? PATIENCE)
  return send(path, 'application/json', JSON.stringify(body), 'Sem conexão com o painel.', late, signal)
}

/** What the panel answered, and that there is no use in asking again. */
class Refused extends Error {}

/** @param bytes how much already went @param waiting if the connection dropped, and it is trying again */
export type Sent = (bytes: number, waiting?: boolean) => void

/** Sends a file to a folder of a server. */
export const upload = (server: string, path: string, file: File, sent: Sent, signal: AbortSignal) => pieces({server, path}, file, sent, signal)
/** Sends a modpack, to create or update a server with it. */
export const uploadPack = async (file: File, sent: Sent, signal: AbortSignal) => (await pieces({}, file, sent, signal)).pack!
/** Sends a server from another place. @param id made by `uploadId`, the same to go on with one that stopped in the middle */
export const uploadServer = async (file: File, id: string, sent: Sent, signal: AbortSignal) => (await pieces({import: '1'}, file, sent, signal, id)).brought!
export const uploadId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('')

/** When the connection drops it goes on from what already arrived, which only the daemon knows: the piece may be there, and only its answer was lost. */
async function pieces(to: Record<string, string>, file: File, sent: Sent, signal: AbortSignal, before?: string): Promise<Uploaded> {
  const id = before ?? uploadId()
  let from = 0, lost = before !== undefined, tries = 0, since = 0
  for (;;) {
    try {
      if (lost) {
        const {size, done} = await api('uploaded', {id}, signal)
        if (done) return done
        from = size <= file.size ? size : 0
        lost = false
        sent(from)
      }
      const query = new URLSearchParams({...to, id, from: String(from), total: String(file.size)}), piece = file.slice(from, from + PIECE)
      const answer = await send<Uploaded>('upload?' + query, 'application/octet-stream', piece, 'O envio parou no meio. Tente de novo.', AbortSignal.timeout(STUCK), signal)
      from += piece.size
      tries = 0
      sent(from)
      if (answer.whole) return answer
    } catch (e) {
      if (signal.aborted || e instanceof Refused) throw e
      if (!tries++) since = Date.now()
      else if (Date.now() - since > INSIST) throw e
      lost = true
      sent(from, true)
      await rest(Math.min(1000 * 2 ** (tries - 1), 15_000), signal)
    }
  }
}

/** Waits, or less if somebody gives up. */
const rest = (time: number, signal: AbortSignal) => new Promise<void>((done, fail) => {
  const stop = () => {
    clearTimeout(timer)
    fail(signal.reason)
  }, timer = setTimeout(() => {
    signal.removeEventListener('abort', stop)
    done()
  }, time)
  signal.addEventListener('abort', stop, {once: true})
})

/** The address a file, a backup or the pack of the players is downloaded from. */
export const fileLink = (server: string, path: string) => '/download?' + new URLSearchParams({server, path})
export const playersLink = (server: string, players: string) => '/download?' + new URLSearchParams({server, players})
export const exportLink = (server: string) => '/download?' + new URLSearchParams({server, export: '1'})
export const backupLink = (server: string, backup: string) => '/download?' + new URLSearchParams({server, backup})

async function send<T>(path: string, type: string, body: BodyInit, cut: string, late?: AbortSignal, signal?: AbortSignal): Promise<T> {
  let response: Response, answer: {error?: string}
  try {
    response = await fetch('/api/' + path, {method: 'POST', headers: {'X-Yukirito': '1', 'Content-Type': type}, body, signal: signal && late ? AbortSignal.any([signal, late]) : signal ?? late})
    answer = await response.json().catch(e => {
      if (e instanceof SyntaxError) return {error: 'O painel não respondeu direito.'}
      throw e
    })
  } catch (e) {
    if (signal?.aborted) throw e
    throw Error(cut)
  }
  if (response.status === 401) ended()
  if (!response.ok) throw response.status < 500 && !BUSY.includes(response.status) ? new Refused(answer.error || 'O painel recusou o pedido.') : Error(answer.error || 'O painel não respondeu direito.')
  return answer as T
}
