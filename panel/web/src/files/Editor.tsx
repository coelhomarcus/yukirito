import {defaultKeymap, history, historyKeymap, indentWithTab} from '@codemirror/commands'
import {bracketMatching, foldGutter, foldKeymap, indentUnit, syntaxHighlighting} from '@codemirror/language'
import {unifiedMergeView} from '@codemirror/merge'
import {highlightSelectionMatches, openSearchPanel, search, searchKeymap} from '@codemirror/search'
import {Compartment, EditorState} from '@codemirror/state'
import {drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers, rectangularSelection} from '@codemirror/view'
import {useEffect, useImperativeHandle, useRef, type Ref} from 'react'
import {isWide} from '../ui'
import {COLORS, languageOf, WORDS} from './language'

export interface EditorHandle { find: () => void }
interface Props {
  ref?: Ref<EditorHandle>
  path: string
  text: string
  /** Mostra o que mudou desde este texto. */
  original?: string
  change: (text: string) => void
  save: () => void
}

/** O que muda desde o original, com um botão para desfazer cada parte. */
const compared = (original: string) => unifiedMergeView({
  original, highlightChanges: true, gutter: true, collapseUnchanged: {margin: 3, minSize: 6},
  mergeControls: (type, action) => {
    const button = document.createElement('button')
    if (type !== 'reject') button.hidden = true
    else Object.assign(button, {type: 'button', className: 'button small', textContent: 'Desfazer', onmousedown: action})
    return button
  }
})

/** O CodeMirror, que só é baixado por quem abre um arquivo. */
export default function Editor({ref, path, text, original, change, save}: Props) {
  const box = useRef<HTMLDivElement>(null), view = useRef<EditorView>(null), compare = useRef(new Compartment()), latest = useRef({change, save})
  latest.current = {change, save}
  useImperativeHandle(ref, () => ({
    find() {
      view.current?.focus()
      if (view.current) openSearchPanel(view.current)
    }
  }), [])
  useEffect(() => {
    const editor = view.current = new EditorView({parent: box.current!, state: EditorState.create({doc: text, extensions: [
      EditorView.cspNonce.of(document.body.dataset.nonce || ''), EditorView.theme({}, {dark: true}), EditorState.phrases.of(WORDS), EditorState.tabSize.of(4), indentUnit.of('  '),
      lineNumbers(), foldGutter(), highlightSpecialChars(), history(), drawSelection(), rectangularSelection(), bracketMatching(), highlightActiveLine(), highlightActiveLineGutter(),
      highlightSelectionMatches(), search({top: true}), syntaxHighlighting(COLORS), languageOf(path), compare.current.of([]), isWide() ? [] : EditorView.lineWrapping,
      keymap.of([{key: 'Mod-s', preventDefault: true, run: () => (latest.current.save(), true)}, ...searchKeymap, ...historyKeymap, ...foldKeymap, ...defaultKeymap, indentWithTab]),
      EditorView.contentAttributes.of({'aria-label': 'Conteúdo de ' + path.split('/').at(-1), autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false'}),
      EditorView.updateListener.of(update => {
        if (update.docChanged) latest.current.change(update.state.doc.toString())
      })
    ]})})
    return () => editor.destroy()
  }, [path])
  //o texto mudou por fora: descartado, ou outra pessoa salvou
  useEffect(() => {
    const old = view.current!.state.doc.toString()
    if (old === text) return
    //troca só o pedaço diferente, para o cursor e a rolagem ficarem no lugar
    let from = 0, to = old.length, end = text.length
    while (from < to && from < end && old[from] === text[from]) from++
    while (to > from && end > from && old[to - 1] === text[end - 1]) to--, end--
    view.current!.dispatch({changes: {from, to, insert: text.slice(from, end)}})
  }, [text])
  useEffect(() => view.current!.dispatch({effects: compare.current.reconfigure(original === undefined ? [] : compared(original))}), [original])
  return <div className="code" ref={box}/>
}
