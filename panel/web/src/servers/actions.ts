import {useState} from 'react'
import {api} from '../api/client'
import type {Calls, Server} from '../api/types'
import {refresh} from '../api/watch'
import {ask, attempt} from '../ui'

/** Enquanto um pedido não volta, os botões dele não respondem. */
export function useBusy() {
  const [busy, setBusy] = useState(false)
  return [busy, async (action: () => Promise<unknown>, done = '') => {
    setBusy(true)
    const good = await attempt(action, done)
    await refresh('state')
    setBusy(false)
    return good
  }] as const
}

export type Verb = Calls['power'][0]['action']

/** Liga, desliga ou reinicia. Encerrar à força pergunta antes: o que não foi salvo se perde. */
export async function act({id, name}: Server, action: Verb) {
  if (action === 'kill' && !await ask(`Encerrar ${name} à força?`, 'O que o mundo ainda não salvou se perde.', 'Encerrar à força')) return
  await attempt(() => api('power', {server: id, action}))
  await refresh('state')
}
