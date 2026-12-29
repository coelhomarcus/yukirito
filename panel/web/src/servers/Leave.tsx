import {useState} from 'react'
import {createPortal} from 'react-dom'
import type {Server} from '../api/types'
import {store} from '../store'
import {Button, Choices, Field, Modal} from '../ui'
import {plural} from '../words'
import {playersOf} from './playing'

export type Leaving = 'stop' | 'restart'
/** In seconds, or undefined for whoever gave up. 0 is now. */
type Answer = number | undefined
interface Asked { title: string, verb: string, who: string, chat: boolean, answer: (after: Answer) => void }

const asked = store<Asked | undefined>(undefined)
const VERBS: Record<Leaving, string> = {stop: 'Desligar', restart: 'Reiniciar'}
const WAITS = [[0, 'Agora'], [60, 'Em 1 minuto'], [300, 'Em 5 minutos'], [600, 'Em 10 minutos']] as const

/**
 * Asks before whoever is playing falls, and lets them be told in the chat. Without anybody it doesn't ask.
 * @param servers those that stop @param behind those that people are reached through them, which go on
 * @param title of the question, for several at once, which is always asked
 */
export function askLeave(action: Leaving, servers: Server[], behind: Server[] = [], title?: string) {
  const {count, unknown} = playersOf([...servers, ...behind])
  if (!title && !count && !unknown) return Promise.resolve<Answer>(0)
  const who = count ? plural(count, 'pessoa está jogando', 'pessoas estão jogando') + (unknown ? ', ou mais: nem todos responderam.' : '.') : unknown ? 'O servidor não respondeu se tem alguém jogando.' : 'Ninguém está jogando agora.'
  return new Promise<Answer>(answer => asked.set({title: title ?? `${VERBS[action]} ${servers[0]!.name}?`, verb: VERBS[action] + (title ? ' todos' : ''), who, chat: (!!count || unknown) && servers.some(one => !one.proxy), answer}))
}

/** Drawn once, by the shell. */
export function Leave() {
  const now = asked.use()
  return now && createPortal(<Question key={now.title} {...now}/>, document.body)
}

function Question({title, verb, who, chat, answer}: Asked) {
  const [after, setAfter] = useState<string>(chat ? '60' : '0'), seconds = Number(after), when = WAITS.find(([wait]) => wait === seconds)![1].toLowerCase()
  const close = (given?: number) => {
    asked.set(undefined)
    answer(given)
  }
  return <Modal size="slim" title={title} about={who} close={() => close()} foot={<><Button onClick={() => close()}>Cancelar</Button><Button look="danger" onClick={() => close(seconds)}>{verb} {when}</Button></>}>
    {chat ? <Field group label="Quando" hint={seconds ? 'O chat do jogo avisa agora, e de novo quando faltar pouco. Dá para cancelar até lá.' : 'Todos caem na hora, sem aviso.'}><Choices label="Quando" options={WAITS.map(([wait, name]) => [String(wait), name] as const)} value={after} change={setAfter}/></Field>
      : <p>{who.startsWith('Ninguém') ? 'Ninguém cai.' : 'Quem está jogando cai na hora.'}</p>}</Modal>
}
