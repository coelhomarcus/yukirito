// Reads the descriptions of the catalogue, which are Markdown with pieces of HTML in it, into something that React draws. Nothing of it reaches the page as HTML.

export type Inline = string | {kind: 'strong' | 'em' | 'del' | 'code', of: Inline[]} | {kind: 'link', to: string, of: Inline[]} | {kind: 'image', from: string, alt: string} | {kind: 'break'}
export type Piece = {kind: 'heading', level: number, of: Inline[]} | {kind: 'text', of: Inline[]} | {kind: 'code', text: string} | {kind: 'quote', of: Piece[]} | {kind: 'list', start?: number, items: Piece[][]} | {kind: 'table', head: Inline[][], rows: Inline[][][]} | {kind: 'line'}

const ENTITIES: Record<string, string> = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', mdash: '—', ndash: '–', hellip: '…', bull: '•', rarr: '→', larr: '←', check: '✓', times: '×'}
const plain = (text: string) => text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi, (whole, ten, sixteen, name) => {
  if (name) return ENTITIES[name.toLowerCase()] ?? whole
  const code = ten ? Number(ten) : parseInt(sixteen, 16)
  return code > 31 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
})

const attribute = (tag: string, name: string) => plain(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)?.slice(1).find(one => one !== undefined) || '').trim()
const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/** The tags that say something in Markdown. The others go away, except what only looks like a tag, as in /msg <player>. */
function untagged(text: string) {
  return text.replace(/<!--[\s\S]*?(?:-->|$)/g, '').replace(/<(script|style|iframe|svg)\b[^>]*>(?:[\s\S]*?<\/\1\s*>)?/gi, '')
    .replace(/<img\b[^>]*>/gi, tag => `![${attribute(tag, 'alt').replace(/[[\]]/g, '')}](${attribute(tag, 'src')})`)
    .replace(/<br\s*\/?>[ \t]*\n?/gi, '\\\n').replace(/<hr\s*\/?>/gi, '\n\n---\n\n')
    .replace(/<(b|strong)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi, (_, _tag, of) => `**${flat(of)}**`).replace(/<(i|em)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi, (_, _tag, of) => `*${flat(of)}*`)
    .replace(/<(code|kbd)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi, (_, _tag, of) => '`' + flat(of) + '`')
    .replace(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi, (_, tag, of) => `[${flat(of.replace(/\\\n/g, ' '))}](${attribute(tag, 'href')})`)
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi, (_, level, of) => `\n\n${'#'.repeat(level)} ${flat(of)}\n\n`)
    .replace(/<summary\b[^>]*>([\s\S]*?)<\/summary\s*>/gi, (_, of) => `\n\n**${flat(of).replace(/^#+\s*|\*\*/g, '')}**\n\n`)
    .replace(/<li\b[^>]*>\s*/gi, '\n- ').replace(/<\/li\s*>/gi, '')
    .replace(/<\/?(?:p|div|center|details|ul|ol|table|thead|tbody|tr|td|th|section|blockquote|pre|header|footer|figure)\b[^>]*>/gi, '\n\n').replace(/<\/?(?:span|font|u|sub|sup|small|big|strong|b|i|em|a|ins|s|picture|source|video|h[1-6]|summary|input|label)\b[^>]*>/gi, '')
}

const LINK = String.raw`\(\s*<?((?:[^\s()<>]|\([^\s()]*\))*)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)`, WORDS = String.raw`((?:\\.|[^\[\]\\]|\[[^\[\]]*\])*)`
const TOKEN = new RegExp([
  String.raw`\\(\n|[!-/:-@[-${'`'}{-~])`, '(`+)([\\s\\S]*?[^`])\\2(?!`)', String.raw`!\[([^\]]*)\]` + LINK, String.raw`\[${WORDS}\]` + LINK, String.raw`<(https?:\/\/[^\s<>]+)>`, String.raw`(https?:\/\/[^\s<>()[\]*]+[^\s<>()[\]*.,;:!?'"])`,
  String.raw`\*\*(?=\S)([\s\S]*?\S)\*\*`, String.raw`(?<!\w)__(?=\S)([\s\S]*?\S)__(?!\w)`, String.raw`\*(?=[^\s*])([^*]*[^\s*])\*`, String.raw`(?<!\w)_(?=[^\s_])([^_]*[^\s_])_(?!\w)`, String.raw`~~(?=\S)([\s\S]*?\S)~~`, String.raw` {2,}\n`
].join('|'))

const DEEPEST = 8
export function inlines(text: string, deep = 0): Inline[] {
  const all: Inline[] = [], add = (more: string) => { if (more) typeof all.at(-1) === 'string' ? all.push(all.pop() as string + more) : all.push(more) }
  for (let rest = text; rest;) {
    const found = deep < DEEPEST ? TOKEN.exec(rest) : null
    if (!found) { add(plain(rest)); break }
    const [whole, escaped, , code, alt, from, words, to, lone, bare, strong, strong2, em, em2, del] = found, inside = (of: string) => inlines(of, deep + 1)
    add(plain(rest.slice(0, found.index)))
    if (escaped !== undefined) escaped === '\n' ? all.push({kind: 'break'}) : add(escaped)
    else if (code !== undefined) all.push({kind: 'code', of: [code.trim()]})
    else if (alt !== undefined) all.push({kind: 'image', from: plain(from!), alt: plain(alt)})
    else if (words !== undefined) all.push({kind: 'link', to: plain(to!), of: inside(words)})
    else if (lone || bare) all.push({kind: 'link', to: plain((lone || bare)!), of: [(lone || bare)!.replace(/^https?:\/\/(www\.)?|\/$/g, '')]})
    else if (strong || strong2) all.push({kind: 'strong', of: inside((strong || strong2)!)})
    else if (em || em2) all.push({kind: 'em', of: inside((em || em2)!)})
    else if (del) all.push({kind: 'del', of: inside(del)})
    else all.push({kind: 'break'})
    rest = rest.slice(found.index + whole.length)
  }
  return all
}

const FENCE = /^\s*(```+|~~~+)/, ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/, RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/, HEADING = /^\s{0,3}(#{1,6})\s*(.+?)\s*#*\s*$/, COLUMNS = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/
const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(cell => inlines(cell.trim().replace(/\\\|/g, '|')))

function pieces(lines: string[], deep: number): Piece[] {
  const all: Piece[] = []
  let words: string[] = []
  const flush = () => {
    const text = words.map(line => line.replace(/^\s+/, '')).join('\n').replace(/\\?\s*$/, '')
    if (text) all.push({kind: 'text', of: inlines(text)})
    words = []
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!, fence = FENCE.exec(line)?.[1], heading = HEADING.exec(line), item = ITEM.exec(line)
    if (fence) {
      flush()
      const start = ++i
      while (i < lines.length && !lines[i]!.trim().startsWith(fence)) i++
      all.push({kind: 'code', text: lines.slice(start, i).join('\n')})
    } else if (!line.trim() || line.trim() === '\\') flush()
    else if (words.length && /^\s*(=+|--+)\s*$/.test(line)) {
      const of = inlines(words.join(' ').trim())
      words = []
      all.push({kind: 'heading', level: line.includes('=') ? 1 : 2, of})
    } else if (RULE.test(line)) {
      flush()
      all.push({kind: 'line'})
    } else if (heading) {
      flush()
      all.push({kind: 'heading', level: heading[1]!.length, of: inlines(heading[2]!)})
    } else if (/^\s*>/.test(line) && deep < DEEPEST) {
      flush()
      const inside: string[] = []
      for (; i < lines.length && lines[i]!.trim() && (/^\s*>/.test(lines[i]!) || !ITEM.test(lines[i]!)); i++) inside.push(lines[i]!.replace(/^\s*>\s?/, ''))
      i--
      all.push({kind: 'quote', of: pieces(inside, deep + 1)})
    } else if (line.includes('|') && COLUMNS.test(lines[i + 1] || '') && lines[i + 1]!.includes('|')) {
      flush()
      const rows: Inline[][][] = []
      for (i += 2; i < lines.length && lines[i]!.includes('|'); i++) rows.push(cells(lines[i]!))
      i--
      all.push({kind: 'table', head: cells(line), rows})
    } else if (item && deep < DEEPEST) {
      flush()
      const edge = item[1]!.length, numbered = /\d/.test(item[2]!), items: string[][] = []
      for (; i < lines.length; i++) {
        const now = lines[i]!, next = ITEM.exec(now), indent = now.length - now.trimStart().length
        if (next && next[1]!.length <= edge + 1) {
          if (/\d/.test(next[2]!) !== numbered || RULE.test(now)) break
          items.push([next[3]!])
        } else if (!now.trim()) {
          const after = lines[i + 1] || '' //a line without anything only ends the list if what comes next isn't of it
          if (!after.trim() || after.length - after.trimStart().length <= edge && !ITEM.test(after)) break
          items.at(-1)!.push('')
        } else if (indent <= edge && (HEADING.test(now) || FENCE.test(now) || /^\s*>/.test(now))) break
        else items.at(-1)!.push(now.slice(Math.min(indent, edge + 2)))
      }
      i--
      all.push({kind: 'list', ...numbered && {start: parseInt(item[2]!)}, items: items.map(one => pieces(one, deep + 1))})
    } else words.push(line)
  }
  flush()
  return all
}

export function markdown(text: string): Piece[] {
  const named = new Map<string, string>()
  //what is code stays as it was written
  const parts = text.slice(0, 200_000).replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split(/(^ *```[\s\S]*?^ *```[^\n]*$|^ *~~~[\s\S]*?^ *~~~[^\n]*$|`[^`\n]+`)/m)
  const whole = parts.map((part, i) => i % 2 ? part : untagged(part).replace(/^ {0,3}\[([^\]\n]+)\]:\s*<?(\S+?)>?(?:\s+["'(].*)?$/gm, (_, name, to) => { named.set(name.toLowerCase(), to); return '' })).join('')
  const linked = named.size ? whole.replace(/\[([^\][\n]+)\](?:\[([^\][\n]*)\])?(?!\()/g, (all, words, name) => { const to = named.get((name || words).toLowerCase()); return to ? `[${words}](${to})` : all }) : whole
  return pieces(linked.split('\n'), 0)
}

/** Only an address that leads somewhere. One without a site is of the catalogue's own. */
export const safe = (to: string) => /^https?:\/\//i.test(to) ? to : /^\/(?!\/)/.test(to) ? 'https://modrinth.com' + to : undefined
/** The only pictures that the security policy lets in. */
export const isOurs = (from: string) => from.startsWith('https://cdn.modrinth.com/')
