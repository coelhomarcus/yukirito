// The colors of each kind of file.
import {json} from '@codemirror/lang-json'
import {yaml} from '@codemirror/lang-yaml'
import {HighlightStyle, StreamLanguage, type StreamParser} from '@codemirror/language'
import {toml} from '@codemirror/legacy-modes/mode/toml'
import {tags as t} from '@lezer/highlight'

/** The files without a language of their own: comments with #, titles and name: value. */
const PLAIN: StreamParser<{value: boolean}> = {
  startState: () => ({value: false}),
  token(stream, now) {
    if (stream.sol()) {
      now.value = false
      if (stream.match(/^\s*[#;].*/)) return 'comment'
      if (stream.match(/^\s*\[[^\]]*\]/)) return 'heading'
      if (stream.match(/^\s*[\w.-]+(?=\s*[:=])/)) return 'propertyName'
      if (stream.match(/^\w+(?=\()/)) return 'keyword'
    }
    if (!now.value && stream.eat(/[:=]/)) {
      now.value = true
      return 'punctuation'
    }
    if (stream.match(/^\s#.*/)) return 'comment'
    if (stream.match(/^"[^"]*"/)) return 'string'
    if (stream.match(/^(true|false)\b/i)) return 'bool'
    if (stream.match(/^-?\d+(\.\d+)?\b/)) return 'number'
    if (!stream.match(/^\w+/)) stream.next()
    return null
  },
  languageData: {commentTokens: {line: '#'}}
}

export const languageOf = (path: string) => /\.ya?ml$/i.test(path) ? yaml() : /\.(json5?|mcmeta)$/i.test(path) ? json() : StreamLanguage.define<unknown>(/\.toml$/i.test(path) ? toml : PLAIN as StreamParser<unknown>)

export const COLORS = HighlightStyle.define([
  {tag: [t.propertyName, t.definition(t.propertyName)], color: '#ff9ccb'}, {tag: [t.string, t.special(t.string)], color: '#9fdc92'}, {tag: [t.number, t.bool, t.null, t.atom], color: '#8ec5ff'},
  {tag: [t.comment, t.lineComment], color: '#8a8a9d', fontStyle: 'italic'}, {tag: [t.heading, t.keyword, t.labelName, t.typeName], color: '#f5c863'}, {tag: [t.punctuation, t.separator], color: '#b4b4c4'}
])

/** What CodeMirror writes on the screen. */
export const WORDS = {
  Find: 'Procurar', Replace: 'Trocar por', next: 'Próximo', previous: 'Anterior', all: 'Selecionar todos', 'match case': 'Diferenciar maiúsculas', regexp: 'Expressão regular', 'by word': 'Palavra inteira',
  replace: 'Trocar', 'replace all': 'Trocar todos', close: 'Fechar', 'current match': 'atual', 'on line': 'na linha', 'replaced $ matches': '$ trocados', 'replaced match on line $': 'trocado na linha $',
  'Go to line': 'Ir para a linha', go: 'Ir', '$ unchanged lines': '$ linhas iguais', 'Folded lines': 'Linhas escondidas', 'Unfolded lines': 'Linhas mostradas', 'folded code': 'linhas escondidas', unfold: 'Mostrar', 'Fold line': 'Esconder', 'Unfold line': 'Mostrar'
}
