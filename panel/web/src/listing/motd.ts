export interface Shade { text: string, look: string }

/** The 16 colors of the game, in the order of the codes. */
export const COLORS = [['0', 'Preto'], ['8', 'Cinza-escuro'], ['7', 'Cinza'], ['f', 'Branco'], ['4', 'Vermelho-escuro'], ['c', 'Vermelho'], ['6', 'Laranja'], ['e', 'Amarelo'], ['2', 'Verde-escuro'], ['a', 'Verde'], ['3', 'Turquesa'], ['b', 'Azul-claro'], ['1', 'Azul-escuro'], ['9', 'Azul'], ['5', 'Roxo'], ['d', 'Rosa']] as const

/** What counts after these codes: a color clears the styles, and §r clears everything. */
function after(codes: string, before: {color: string, styles: string} = {color: '', styles: ''}) {
  let {color, styles} = before
  for (const [, letter] of codes.matchAll(/§(.)/gs)) {
    const code = letter!.toLowerCase()
    if (/[0-9a-f]/.test(code)) [color, styles] = [code, '']
    else if (code === 'r') [color, styles] = ['', '']
    else if (/[klmno]/.test(code) && !styles.includes(code)) styles += code
  }
  return {color, styles}
}

/** The lines of the message with the colors of the game. As in it, the second line goes on with the color of the first. */
export function shades(motd: string): Shade[][] {
  let now = after('')
  return motd.split('\n').map(line => {
    const [first = '', ...rest] = line.split('§'), pieces: Shade[] = []
    const add = (text: string) => text && pieces.push({text, look: [now.color && 'c' + now.color, ...[...now.styles].map(one => 's' + one)].filter(Boolean).join(' ')})
    add(first)
    for (const each of rest) {
      now = after('§' + each.charAt(0), now)
      add(each.slice(1))
    }
    return pieces
  })
}

/** Puts a code where the cursor is. With a part selected, only it changes, and what comes after stays as it was. */
export function paint(motd: string, from: number, to: number, code: string) {
  const mark = '§' + code, start = motd.slice(0, from), chosen = motd.slice(from, to), end = motd.slice(to), color = /[0-9a-fr]/.test(code)
  if (!chosen) return {motd: start + mark + end, from: from + 2, to: from + 2}
  const inside = color ? chosen.replace(/§[0-9a-fr]/gi, '') : chosen, was = after(motd.slice(0, to)), back = end.trim() && !/^\s*§[0-9a-fr]/i.test(end) ? '§' + (was.color || 'r') + [...was.styles].map(one => '§' + one).join('') : ''
  return {motd: start + mark + inside + back + end, from: from + 2, to: from + 2 + inside.length}
}
