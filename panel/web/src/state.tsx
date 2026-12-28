import {createContext, use, type ReactNode} from 'react'
import {useWatch} from './api/watch'
import type {Server, State} from './api/types'
import {bytes} from './words'

export interface Now {
  /** Falta até a primeira resposta. Sem contato, é a última, com os servidores sem resposta. */
  state?: State
  lost: boolean
  error?: string
}

const Context = createContext<Now>({lost: false})
export const useServers = () => use(Context)

/** Pergunta pelos servidores enquanto se está dentro do painel, uma vez só para a página toda. */
export function StateProvider({children}: {children: ReactNode}) {
  const {data, error} = useWatch('state', {}, 2000)
  const state = data && error ? {...data, servers: data.servers.map(server => ({...server, state: 'LOST' as const}))} : data
  return <Context value={{state, lost: !!error, error: error?.message}}>{children}</Context>
}

export const isRunning = (server: Server) => server.state !== 'OFF' || server.wanted
/** Se dá para ligar. */
export const isReady = (server: Server) => server.install === 'READY' && !server.busy && server.state !== 'LOST'

export type Mood = 'on' | 'busy' | 'fail' | 'off'

/** O estado de um servidor em palavras. */
export function status(server: Server): [Mood, string] {
  if (server.state === 'LOST') return ['fail', 'Sem resposta']
  if (server.install === 'INSTALLING') return ['busy', 'Instalando']
  if (server.install === 'FAILED') return ['fail', 'A instalação falhou']
  if (server.busy) return ['busy', server.busy]
  if (server.state === 'STARTING') return ['busy', 'Ligando']
  if (server.state === 'STOPPING') return ['busy', 'Desligando']
  if (server.state === 'OFF') return server.wanted ? ['fail', 'Caiu, vai ligar de novo'] : server.problem ? ['fail', 'Não ficou no ar'] : ['off', 'Desligado']
  return ['on', server.outdated ? 'No ar, falta reiniciar' : 'No ar']
}

/** Se há um processo dele de pé, ligado ou a caminho. */
export const isAlive = ({state}: Server) => state === 'ON' || state === 'STARTING' || state === 'STOPPING'
/** Por que ele não está no ar, se não é porque alguém desligou. */
export const whyDown = ({install, error, state, problem}: Server) => install === 'FAILED' ? error : state === 'OFF' ? problem : undefined

export interface Step { name: string, value: string, of?: string, part?: number, whole?: number }
/** Onde está a instalação, em palavras. Sem `whole`, não se sabe quanto falta. */
export function installing({install, progress}: Pick<Server, 'install' | 'progress'>): Step | undefined {
  if (install !== 'INSTALLING') return
  if (!progress) return {name: 'Preparando', value: 'Procurando o arquivo'}
  const {done, total, setup} = progress
  if (setup) return {name: 'Último passo', value: 'Rodando o instalador'}
  return total ? {name: 'Baixando', value: bytes(done), of: 'de ' + bytes(total), part: done, whole: total} : {name: 'Baixando', value: bytes(done)}
}

/** O programa e a versão, como "Paper 1.21.11". */
export const kindOf = ({program, version}: Server) => (program + ' ' + version).trim()
/** O que os jogadores digitam. O painel e os servidores estão na mesma máquina. */
export const addressOf = ({port, internal}: Pick<Server, 'port' | 'internal'>) => (internal ? '127.0.0.1' : location.hostname) + ':' + port
