export interface Shade { text: string, look: string }

/** As 16 cores do jogo, na ordem dos códigos. */
export const COLORS = [['0', 'Preto'], ['8', 'Cinza-escuro'], ['7', 'Cinza'], ['f', 'Branco'], ['4', 'Vermelho-escuro'], ['c', 'Vermelho'], ['6', 'Laranja'], ['e', 'Amarelo'], ['2', 'Verde-escuro'], ['a', 'Verde'], ['3', 'Turquesa'], ['b', 'Azul-claro'], ['1', 'Azul-escuro'], ['9', 'Azul'], ['5', 'Roxo'], ['d', 'Rosa']] as const

/** O que vale depois destes códigos: uma cor apaga os estilos, e o §r apaga tudo. */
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

/** As linhas da mensagem com as cores do jogo. Como nele, a segunda linha continua com a cor da primeira. */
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

/** Põe um código onde o cursor está. Com um trecho marcado, só ele muda, e o que vem depois fica como estava. */
export function paint(motd: string, from: number, to: number, code: string) {
  const mark = '§' + code, start = motd.slice(0, from), chosen = motd.slice(from, to), end = motd.slice(to), color = /[0-9a-fr]/.test(code)
  if (!chosen) return {motd: start + mark + end, from: from + 2, to: from + 2}
  const inside = color ? chosen.replace(/§[0-9a-fr]/gi, '') : chosen, was = after(motd.slice(0, to)), back = end.trim() && !/^\s*§[0-9a-fr]/i.test(end) ? '§' + (was.color || 'r') + [...was.styles].map(one => '§' + one).join('') : ''
  return {motd: start + mark + inside + back + end, from: from + 2, to: from + 2 + inside.length}
}
