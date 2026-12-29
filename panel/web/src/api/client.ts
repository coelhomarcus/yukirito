import type {Calls, SentPack} from './types'

/** The longest wait for an answer. A connection that dropped silently can't hold the page. */
const PATIENCE = 45_000
/** Creating asks the program's source for the versions, and a big folder takes long to become a .zip. */
const SLOW: Partial<Record<keyof Calls, number>> = {create: 100_000, createproject: 100_000, moreproject: 100_000, preview: 70_000, absentproject: 70_000, repositories: 70_000, connectedgithub: 70_000, lookproject: 70_000, versions: 70_000, targets: 70_000, fates: 70_000, switch: 100_000, delete: 130_000, zip: 600_000, unzip: 600_000, copy: 600_000, erase: 120_000, changes: 70_000, playerpack: 190_000, settextures: 300_000}
/** An upload goes in pieces of this size: what is in front of the panel may refuse a huge request. */
const PIECE = 8 << 20, TRIES = 3

/** The session is over: who listens goes back to the screen to sign in. */
let ended = () => {}
export const onEnd = (listener: () => void) => { ended = listener }

export async function api<P extends keyof Calls>(path: P, body: Calls[P][0], signal?: AbortSignal): Promise<Calls[P][1]> {
  const late = AbortSignal.timeout(SLOW[path] ?? PATIENCE)
  return send(path, 'application/json', JSON.stringify(body), 'Sem conexão com o painel.', late, signal)
}

/** What the panel answered, and that there is no use in asking again. */
class Refused extends Error {}

/** Sends a file to a folder of a server. @param sent how much already went, in bytes */
export const upload = (server: string, path: string, file: File, sent: (bytes: number) => void, signal: AbortSignal) => pieces({server, path}, file, sent, signal)
/** Sends a modpack, to create or update a server with it. */
export const uploadPack = async (file: File, sent: (bytes: number) => void, signal: AbortSignal) => (await pieces({}, file, sent, signal)).pack!

async function pieces(to: Record<string, string>, file: File, sent: (bytes: number) => void, signal: AbortSignal) {
  let answer: {pack?: SentPack} = {}
  const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('')
  let from = 0
  do {
    const query = new URLSearchParams({...to, id, from: String(from), total: String(file.size)}), piece = file.slice(from, from + PIECE)
    for (let i = 1; ; i++) {
      try {
        answer = await send('upload?' + query, 'application/octet-stream', piece, 'O envio parou no meio. Tente de novo.', undefined, signal)
        break
      } catch (e) {
        if (signal.aborted || e instanceof Refused || i === TRIES) throw e
        await new Promise(done => setTimeout(done, 1000 * i))
      }
    }
    from += piece.size
    sent(from)
  } while (from < file.size)
  return answer
}

/** The address a file, a backup or the pack of the players is downloaded from. */
export const fileLink = (server: string, path: string) => '/download?' + new URLSearchParams({server, path})
export const playersLink = (server: string, players: string) => '/download?' + new URLSearchParams({server, players})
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
  if (!response.ok) throw response.status < 500 ? new Refused(answer.error || 'O painel recusou o pedido.') : Error(answer.error || 'O painel não respondeu direito.')
  return answer as T
}
