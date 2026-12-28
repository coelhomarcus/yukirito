import {upload} from '../api/client'
import {refresh} from '../api/watch'
import {guard, store} from '../store'
import {tell} from '../ui'
import {plural} from '../words'
import {inside} from './place'

/** O que está sendo enviado. Continua ao trocar de página, e só um arquivo vai de cada vez. */
export interface Sending { name: string, sent: number, size: number, left: number }
export const sending = store<Sending | null>(null)
guard(() => !!sending.get())

const queue: {server: string, folder: string, file: File}[] = []
let control = new AbortController()

export function send(server: string, folder: string, files: readonly File[]) {
  queue.push(...files.map(file => ({server, folder, file})))
  if (!sending.get() && queue.length) void run()
}
export function cancel() {
  queue.length = 0
  control.abort()
}

async function run() {
  let done = 0
  control = new AbortController()
  try {
    for (let next; (next = queue.shift()); done++) {
      const {server, folder, file} = next, show = (sent: number) => sending.set({name: file.name, sent, size: file.size, left: queue.length})
      show(0)
      await upload(server, inside(folder, file.name), file, show, control.signal)
      await refresh('files')
    }
    tell(plural(done, 'arquivo enviado.', 'arquivos enviados.'), true)
  } catch (e) {
    queue.length = 0
    tell(control.signal.aborted ? 'Envio cancelado.' : (e as Error).message)
  }
  sending.set(null)
  void refresh('files')
}
