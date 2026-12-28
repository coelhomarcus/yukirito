// As linhas do console: o que há em cada uma e como ela é pintada.

export type Kind = 'info' | 'warn' | 'error' | 'own'

export interface Line {
  text: string
  time?: string
  /** De quem é: um plugin ou uma parte do servidor. */
  from?: string
  /** Falta nas linhas soltas, que são continuação da de cima. */
  kind?: Kind
}

/** Como o Paper e o Velocity escrevem, e como os outros: "[12:30:01 INFO]: oi" e "[12:30:01] [Server thread/INFO] [mod/]: oi", às vezes com a data. */
const SHORT = /^\[([\d:]+) (\w+)\](?: \[([^\]]+)\])?: ?(.*)$/, LONG = /^\[(?:\w+ )?(\d\d:\d\d:\d\d)(?:\.\d+)?\] \[[^\]]*\/(\w+)\](?: \[([^\]]*)\])?: ?(.*)$/
/** O que o próprio daemon escreve no meio, como o andamento da instalação. */
const OURS = /^\[yukirito\] (.*)$/

/** Separa uma linha do console em hora, gravidade, de quem é e texto. */
export function parse(raw: string): Line {
  const ours = OURS.exec(raw), parts = SHORT.exec(raw) || LONG.exec(raw)
  if (ours) return {text: ours[1]!, from: 'yukirito', kind: 'info'}
  if (!parts) return raw.startsWith('WARNING:') ? {text: raw, kind: 'warn'} : {text: raw} //os do próprio Java
  const [, time, level = '', by, rest = ''] = parts, own = by ? null : /^\[([\w-]{2,24})\] (.+)$/.exec(rest)
  return {time, from: own ? own[1] : by?.replace(/\/.*$/, '').split('.').at(-1), text: own?.[2] ?? rest, kind: level === 'WARN' ? 'warn' : /ERROR|FATAL|SEVERE/.test(level) ? 'error' : 'info'}
}

/** Um pedaço de uma linha, com a classe que o pinta. */
export type Piece = readonly [text: string, look?: string]

/** O que se destaca numa linha: cor do jogo ou do terminal, texto entre aspas, UUID, endereço ou hora, número. */
const TOKENS = /§([0-9a-fk-or])|\x1b\[([\d;]*)m|("[^"]{1,200}"|(?<![\p{L}\d])'[^']{1,80}'(?!\p{L}))|([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})|(<ip address withheld>|\/?\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?)|(?<![\p{L}\d_.§-])(-?\d+(?:[.,:]\d+)*(?:%|ms|s|MB|GB|m)?)(?![\p{L}\d_])/giu
const ANSI: Record<number, string> = {30: '0', 31: '4', 32: '2', 33: '6', 34: '1', 35: '5', 36: '3', 37: '7', 90: '8', 91: 'c', 92: 'a', 93: 'e', 94: '9', 95: 'd', 96: 'b', 97: 'f'}

/** Pinta uma linha do console. */
export function painted(text: string): Piece[] {
  const pieces: Piece[] = []
  const mark = /^\[[^\]]{2,30}\] /.exec(text)?.[0] //como [server connection]
  if (mark) {
    pieces.push([mark, 'dim'])
    text = text.slice(mark.length)
  }
  let color = '', bold = false, at = 0
  function plain(piece: string) {
    if (piece) pieces.push([piece, [color && 'c' + color, bold && 'bold'].filter(Boolean).join(' ') || undefined])
  }
  for (const found of text.matchAll(TOKENS)) {
    plain(text.slice(at, found.index))
    at = found.index + found[0].length
    const [all, code, ansi, quote, id, address] = found
    if (code) {
      if (/[0-9a-f]/i.test(code)) [color, bold] = [code.toLowerCase(), false]
      else if (/l/i.test(code)) bold = true
      else if (/r/i.test(code)) [color, bold] = ['', false]
    } else if (ansi !== undefined) {
      for (const part of (ansi || '0').split(';').map(Number)) {
        if (part === 0) [color, bold] = ['', false]
        else if (part === 1) bold = true
        else if (part === 39) color = ''
        else color = ANSI[part] ?? color
      }
    } else if (color) plain(all)
    else pieces.push([all, quote ? 'quote' : id || address ? 'dim' : 'number'])
  }
  plain(text.slice(at))
  return pieces
}

/** Sem os códigos de cor. */
export const clean = (text: string) => text.replace(/§[0-9a-fk-or]|\x1b\[[\d;]*m/gi, '')

/** Um texto com o que se procura marcado. */
export function marked(text: string, search: string): Piece[] {
  const pieces: Piece[] = [], low = text.toLowerCase(), wanted = search.toLowerCase()
  let at = 0
  if (wanted) for (let i; (i = low.indexOf(wanted, at)) >= 0; at = i + wanted.length) pieces.push([text.slice(at, i)], [text.slice(i, i + wanted.length), 'mark'])
  return [...pieces, [text.slice(at)] as const].filter(([piece]) => piece)
}
