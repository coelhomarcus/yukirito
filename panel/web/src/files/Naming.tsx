import {useState, type FormEvent} from 'react'
import {Button, Field, Hint, Input, Modal} from '../ui'
import {cleaned, mistakeIn, nameOf, parentOf} from './place'

/** What the open window does. */
export type Asking = {what: 'file', folder: string} | {what: 'folder', folder: string} | {what: 'rename', path: string} | {what: 'move', paths: string[]}

/** Where something is, for who reads. */
export const whereIs = (folder: string) => folder ? 'na pasta ' + folder : 'na pasta do servidor'

/** The window for the name of something, or for where it goes. */
export function Naming({asking, busy, send, close}: {asking: Asking, busy: boolean, send: (text: string) => void, close: () => void}) {
  const {what} = asking, own = asking.what === 'rename' ? nameOf(asking.path) : '', from = asking.what === 'move' ? parentOf(asking.paths[0]!) : '', [text, type] = useState(what === 'move' ? '/' + from : own), [tried, setTried] = useState(false)
  const mistake = asking.what === 'move' ? asking.paths.every(path => parentOf(path) === cleaned(text)) ? 'Já está nesta pasta.' : '' : own && text.trim() === own ? 'É o nome de agora.' : mistakeIn(text.trim())
  const [title, verb, label, hint] = asking.what === 'file' ? ['Novo arquivo', 'Criar e abrir', 'Nome', `Com o final dele, como .yml ou .txt. Fica ${whereIs(asking.folder)}.`] : asking.what === 'folder' ? ['Nova pasta', 'Criar pasta', 'Nome', `Fica ${whereIs(asking.folder)}.`]
    : asking.what === 'move' ? [asking.paths.length === 1 ? 'Mover ' + nameOf(asking.paths[0]!) : `Mover ${asking.paths.length} itens`, 'Mover', 'Para a pasta', 'A partir da pasta do servidor. Uma pasta que não existe é criada.']
      : ['Mudar o nome', 'Mudar o nome', 'Nome', `Está ${whereIs(parentOf(asking.path))}.`]
  function submit(event: FormEvent) {
    event.preventDefault()
    setTried(true)
    if (!mistake) send(what === 'move' ? cleaned(text) : text.trim())
  }
  return <Modal size="slim" title={title} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button type="submit" form="naming" look="main" disabled={busy}>{verb}</Button></>}>
    <form id="naming" onSubmit={submit}><Field label={label!} hint={hint}><Input autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} aria-invalid={tried && !!mistake} value={text} onChange={event => type(event.target.value)}/>{tried && mistake && <Hint bad>{mistake}</Hint>}</Field></form></Modal>
}
