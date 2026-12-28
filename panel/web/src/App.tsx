import {useCallback, useEffect, useRef, useState} from 'react'
import {useNavigate} from 'react-router'
import {HOME} from './address'
import {api, onEnd} from './api/client'
import type {Session} from './api/types'
import {queries} from './api/watch'
import {Door} from './door/Door'
import {Shell} from './shell/Shell'
import {StateProvider} from './state'
import {hasUnsaved} from './store'
import {ask, Loading, Overlays, tell} from './ui'

/** Who is in the panel, or the screen to sign in. */
export function App() {
  const [session, setSession] = useState<Session>(), inside = useRef(false), navigate = useNavigate()
  const start = useCallback(async () => {
    try {
      const next = await api('session', {})
      if (next.stage !== 'in') {
        queries.clear() //nothing that was on the screen stays for who signs in next
        if (inside.current) tell('Sua sessão acabou. Entre de novo.')
      }
      inside.current = next.stage === 'in'
      setSession(next)
    } catch (e) {
      tell((e as Error).message)
      setTimeout(start, 3000)
    }
  }, [])
  useEffect(() => {
    onEnd(start)
    start()
  }, [start])

  async function leave() {
    if (hasUnsaved() && !await ask('Sair sem salvar?', 'O que você mudou e não salvou continua só enquanto esta aba estiver aberta.', 'Sair')) return
    inside.current = false
    await api('logout', {}).catch(() => {})
    navigate(HOME)
    start()
  }
  return <>
    {!session ? <div className="grid min-h-dvh place-content-center"><Loading/></div> : session.stage === 'in' ? <StateProvider><Shell user={session.user || ''} leave={leave}/></StateProvider>
      : <Door stage={session.stage} entered={() => { tell(''); start() }}/>}
    <Overlays/>
  </>
}
