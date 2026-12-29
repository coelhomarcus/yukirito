import type {IncomingMessage} from 'node:http'
import {Readable} from 'node:stream'
import {Refusal} from './refusal'

/** When nobody answers. */
const SILENT = 'O daemon não responde. Os servidores podem estar no ar mesmo assim: veja se o serviço dele está ligado.'

/** Talks to the daemon, which has the servers, may be on another container and may be off. */
export class Daemon {
  constructor(readonly url: string, readonly token: string) {}

  async ask<T>(path: string, body: object, seconds = 30): Promise<T> {
    return read(await this.#send(path, {method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(seconds * 1000)}, SILENT))
  }

  /** Passes a file, or a piece of one, on to the daemon, without keeping it here. */
  async send<T>(query: string, content: IncomingMessage): Promise<T> {
    return read(await this.#send('upload?' + query, {
      method: 'POST', body: Readable.toWeb(content) as unknown as BodyInit, headers: {'Content-Length': content.headers['content-length']!}, signal: AbortSignal.timeout(600_000)
    }, 'O envio parou no meio. Tente de novo.'))
  }

  /** A file of a server. @param gone when nobody wants it anymore */
  async open(query: string, gone: AbortSignal) {
    const late = new AbortController(), timer = setTimeout(() => late.abort(), 30_000) //only until it starts: a large one takes long
    try {
      const response = await this.#send('download?' + query, {signal: AbortSignal.any([gone, late.signal])}, SILENT)
      if (response.status === 200) return response
      await read(response)
    } finally {
      clearTimeout(timer)
    }
    throw new Refusal(502, 'O daemon não mandou o arquivo.')
  }

  async #send(path: string, options: RequestInit, silent: string) {
    try {
      //a connection kept from before may have been closed by the daemon, and Bun has a limit of its own of 5 minutes
      return await fetch(`${this.url}/${path}`, {...options, headers: {...options.headers, Authorization: 'Bearer ' + this.token}, keepalive: false, timeout: false} as RequestInit)
    } catch {
      throw new Refusal(503, silent)
    }
  }
}

async function read<T>(response: Response): Promise<T> {
  if (response.status === 403) throw new Refusal(502, 'O daemon recusou o painel: o DAEMON_TOKEN dos dois precisa ser o mesmo.')
  let answer: any
  try {
    answer = await response.json()
  } catch (e) {
    if (!(e instanceof SyntaxError)) throw new Refusal(503, SILENT)
  }
  if (!answer || typeof answer !== 'object' || response.status !== 200 && !answer.error) throw new Refusal(502, 'O daemon respondeu algo que o painel não entende. As versões dos dois são as mesmas?')
  if (response.status !== 200) throw new Refusal(response.status === 400 ? 400 : 502, answer.error)
  return answer
}
