import {defaultKeymap, history, historyKeymap, indentWithTab} from '@codemirror/commands'
import {bracketMatching, foldGutter, foldKeymap, indentUnit, syntaxHighlighting} from '@codemirror/language'
import {unifiedMergeView} from '@codemirror/merge'
import {highlightSelectionMatches, openSearchPanel, search, searchKeymap} from '@codemirror/search'
import {Compartment, EditorState} from '@codemirror/state'
import {drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers, rectangularSelection} from '@codemirror/view'
import {useEffect, useImperativeHandle, useRef, type Ref} from 'react'
import {isWide} from '../ui'
import {buttonLook} from '../ui/looks'
import {COLORS, languageOf, WORDS} from './language'

export interface EditorHandle { find: () => void }
interface Props {
  ref?: Ref<EditorHandle>
  path: string
  text: string
  /** Shows what changed since this text. */
  original?: string
  change: (text: string) => void
  save: () => void
}

/** What changes from the original, with a button to undo each part. */
const compared = (original: string) => unifiedMergeView({
  original, highlightChanges: true, gutter: true, collapseUnchanged: {margin: 3, minSize: 6},
  mergeControls: (type, action) => {
    const button = document.createElement('button')
    if (type !== 'reject') button.hidden = true
    else Object.assign(button, {type: 'button', className: buttonLook({small: true}) + ' min-h-6! px-[9px]! font-sans text-sm!', textContent: 'Desfazer', onmousedown: action})
    return button
  }
})

/** CodeMirror, which is only downloaded by who opens a file. */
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
  //the text changed from outside: discarded, or someone else saved
  useEffect(() => {
    const old = view.current!.state.doc.toString()
    if (old === text) return
    //only replaces the piece that differs, so that the cursor and the scroll stay in place
    let from = 0, to = old.length, end = text.length
    while (from < to && from < end && old[from] === text[from]) from++
    while (to > from && end > from && old[to - 1] === text[end - 1]) to--, end--
    view.current!.dispatch({changes: {from, to, insert: text.slice(from, end)}})
  }, [text])
  useEffect(() => view.current!.dispatch({effects: compare.current.reconfigure(original === undefined ? [] : compared(original))}), [original])
  return <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-1" ref={box}/>
}
