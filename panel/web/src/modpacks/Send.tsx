// A modpack of one's own, sent from the computer: one that isn't in the catalogue.
import {Upload} from 'lucide-react'
import {useRef, useState, type ReactNode} from 'react'
import {uploadPack} from '../api/client'
import type {SentPack} from '../api/types'
import {Button, Modal, tell} from '../ui'
import {Meter} from '../ui/Gauge'
import {bytes} from '../words'

/** Chooses the file, sends it and gives back what is in it. */
export function SendPack({done, className, children}: {done: (pack: SentPack) => void, className?: string, children: ReactNode}) {
  const input = useRef<HTMLInputElement>(null), control = useRef<AbortController>(undefined), [sending, setSending] = useState<{file: File, sent: number, waiting?: boolean}>()
  async function send(file: File) {
    const own = control.current = new AbortController()
    setSending({file, sent: 0})
    try {
      done(await uploadPack(file, (sent, waiting) => setSending({file, sent, waiting}), own.signal))
    } catch (e) {
      if (!own.signal.aborted) tell((e as Error).message)
    }
    setSending(undefined)
  }
  return <><Button className={className} icon={Upload} onClick={() => input.current!.click()}>{children}</Button>
    <input ref={input} type="file" accept=".mrpack" hidden onChange={event => {
      const file = event.target.files?.[0]
      event.target.value = '' //the same one can be chosen again
      if (file) void send(file)
    }}/>
    {sending && <Modal size="slim" title="Enviando o modpack" about={sending.file.name} close={() => control.current?.abort()} foot={<Button onClick={() => control.current?.abort()}>Cancelar</Button>}>
      <p className="mb-3 tabular-nums" role="status">{sending.waiting ? 'Sem conexão, tentando de novo' : sending.sent < sending.file.size ? `${bytes(sending.sent)} de ${bytes(sending.file.size)}` : 'Lendo o que tem nele'}</p><Meter className="h-1.5" part={sending.sent} whole={sending.file.size} label="Quanto já foi enviado"/></Modal>}</>
}
