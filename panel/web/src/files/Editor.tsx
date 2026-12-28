import {defaultKeymap, history, historyField, historyKeymap, indentWithTab} from '@codemirror/commands'
import {bracketMatching, foldGutter, foldKeymap, indentUnit, syntaxHighlighting} from '@codemirror/language'
import {unifiedMergeView} from '@codemirror/merge'
import {highlightSelectionMatches, openSearchPanel, search, searchKeymap} from '@codemirror/search'
import {Compartment, EditorState, type StateEffect} from '@codemirror/state'
import {drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers, rectangularSelection} from '@codemirror/view'
import {useEffect, useImperativeHandle, useRef, type Ref} from 'react'
import {isWide} from '../ui'
import {buttonLook} from '../ui/looks'
import {COLORS, languageOf, WORDS} from './language'

export interface EditorHandle { find: () => void }
/** Where the typing is. */
export interface Cursor { line: number, column: number, chosen: number }
interface Props {
  ref?: Ref<EditorHandle>
  path: string
  text: string
  /** Shows what changed since this text. */
  original?: string
  change: (text: string) => void
  save: () => void
  moved: (cursor: Cursor) => void
  /** Another tab came to the front, and this one is still open: its cursor, its scroll and what can be undone wait for it. */
  stays: () => boolean
  /** Which file it is, of all the servers. */
  id: string
}

const kept = new Map<string, {state: {doc: string}, scroll: StateEffect<unknown>}>(), FIELDS = {history: historyField}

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
export default function Editor({ref, id, path, text, original, change, save, moved, stays}: Props) {
  const box = useRef<HTMLDivElement>(null), view = useRef<EditorView>(null), compare = useRef(new Compartment()), latest = useRef({change, save, moved, stays})
  latest.current = {change, save, moved, stays}
  useImperativeHandle(ref, () => ({
    find() {
      view.current?.focus()
      if (view.current) openSearchPanel(view.current)
    }
  }), [])
  useEffect(() => {
    const before = kept.get(id), again = before?.state.doc === text ? before : undefined, extensions = [
      EditorView.cspNonce.of(document.body.dataset.nonce || ''), EditorView.theme({}, {dark: true}), EditorState.phrases.of(WORDS), EditorState.tabSize.of(4), indentUnit.of('  '),
      lineNumbers(), foldGutter(), highlightSpecialChars(), history(), drawSelection(), rectangularSelection(), bracketMatching(), highlightActiveLine(), highlightActiveLineGutter(),
      highlightSelectionMatches(), search({top: true}), syntaxHighlighting(COLORS), languageOf(path), compare.current.of([]), isWide() ? [] : EditorView.lineWrapping,
      keymap.of([{key: 'Mod-s', preventDefault: true, run: () => (latest.current.save(), true)}, ...searchKeymap, ...historyKeymap, ...foldKeymap, ...defaultKeymap, indentWithTab]),
      EditorView.contentAttributes.of({'aria-label': 'Conteúdo de ' + path.split('/').at(-1), autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false'}),
      EditorView.updateListener.of(update => {
        if (update.docChanged) latest.current.change(update.state.doc.toString())
        if (update.docChanged || update.selectionSet) tell(update.state)
      })
    ]
    const editor = view.current = new EditorView({parent: box.current!, scrollTo: again?.scroll, state: again ? EditorState.fromJSON(again.state, {extensions}, FIELDS) : EditorState.create({doc: text, extensions})})
    function tell({doc, selection: {main, ranges}}: EditorState) {
      const line = doc.lineAt(main.head)
      latest.current.moved({line: line.number, column: main.head - line.from + 1, chosen: ranges.reduce((sum, range) => sum + range.to - range.from, 0)})
    }
    tell(editor.state)
    if (isWide()) editor.focus()
    return () => {
      if (latest.current.stays()) kept.set(id, {state: editor.state.toJSON(FIELDS), scroll: editor.scrollSnapshot()})
      else kept.delete(id)
      editor.destroy()
    }
  }, [id])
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
