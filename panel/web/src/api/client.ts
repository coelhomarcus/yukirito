import type {Calls} from './types'

/** O mais que se espera por uma resposta. Uma conexão que caiu calada não pode prender a página. */
const PATIENCE = 45_000
/** Criar pergunta pelas versões à fonte do programa, e uma pasta grande demora a virar .zip. */
const SLOW: Partial<Record<keyof Calls, number>> = {create: 100_000, versions: 70_000, delete: 130_000, zip: 600_000, unzip: 600_000, copy: 600_000, erase: 120_000}
/** Um envio vai em pedaços deste tamanho: o que está na frente do painel pode recusar um pedido enorme. */
const PIECE = 8 << 20, TRIES = 3

/** A sessão acabou: quem ouve volta para a tela de entrar. */
let ended = () => {}
export const onEnd = (listener: () => void) => { ended = listener }

export async function api<P extends keyof Calls>(path: P, body: Calls[P][0], signal?: AbortSignal): Promise<Calls[P][1]> {
  const late = AbortSignal.timeout(SLOW[path] ?? PATIENCE)
  return send(path, 'application/json', JSON.stringify(body), 'Sem conexão com o painel.', late, signal)
}

/** O que o painel respondeu, e que não adianta pedir de novo. */
class Refused extends Error {}

/** Envia um arquivo para uma pasta de um servidor. @param sent quanto já foi, em bytes */
export async function upload(server: string, path: string, file: File, sent: (bytes: number) => void, signal: AbortSignal) {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('')
  let from = 0
  do {
    const query = new URLSearchParams({server, path, id, from: String(from), total: String(file.size)}), piece = file.slice(from, from + PIECE)
    for (let i = 1; ; i++) {
      try {
        await send('upload?' + query, 'application/octet-stream', piece, 'O envio parou no meio. Tente de novo.', undefined, signal)
        break
      } catch (e) {
        if (signal.aborted || e instanceof Refused || i === TRIES) throw e
        await new Promise(done => setTimeout(done, 1000 * i))
      }
    }
    from += piece.size
    sent(from)
  } while (from < file.size)
}

/** O endereço de onde se baixa um arquivo ou um backup. */
export const fileLink = (server: string, path: string) => '/download?' + new URLSearchParams({server, path})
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
