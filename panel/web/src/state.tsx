import {createContext, use, type ReactNode} from 'react'
import {useWatch} from './api/watch'
import type {Server, State} from './api/types'
import {bytes, left} from './words'

export interface Now {
  /** Missing until the first answer. Without contact, it is the last one, with the servers not answering. */
  state?: State
  lost: boolean
  error?: string
}

const Context = createContext<Now>({lost: false})
export const useServers = () => use(Context)

/** Asks about the servers while one is inside the panel, only once for the whole page. */
export function StateProvider({children}: {children: ReactNode}) {
  const {data, error} = useWatch('state', {}, 2000)
  const state = data && error ? {...data, servers: data.servers.map(server => ({...server, state: 'LOST' as const}))} : data
  return <Context value={{state, lost: !!error, error: error?.message}}>{children}</Context>
}

export const isRunning = (server: Server) => server.state !== 'OFF' || server.wanted
/** If it can be turned on. */
export const isReady = (server: Server) => server.install === 'READY' && !server.busy && server.state !== 'LOST'

export type Mood = 'on' | 'busy' | 'fail' | 'off'

/** The state of a server in words. */
export function status(server: Server): [Mood, string] {
  if (server.state === 'LOST') return ['fail', 'Sem resposta']
  if (server.install === 'INSTALLING') return ['busy', server.copying ? 'Copiando' : server.bringing ? 'Importando os arquivos' : 'Instalando']
  if (server.install === 'FAILED') return ['fail', server.copying ? 'A cópia falhou' : 'A instalação falhou']
  if (server.busy) return ['busy', server.busy]
  if (server.state === 'STARTING') return ['busy', 'Ligando']
  if (server.state === 'STOPPING') return ['busy', 'Desligando']
  if (server.state === 'OFF') return server.wanted ? ['fail', 'Caiu, vai ligar de novo'] : server.problem ? ['fail', 'Não ficou ligado'] : ['off', 'Desligado']
  if (server.leaving) return ['busy', (server.leaving.action === 'stop' ? 'Desliga em ' : 'Reinicia em ') + left(server.leaving.seconds)]
  return ['on', server.outdated ? 'Ligado, falta reiniciar' : 'Ligado']
}

/** If there is a process of it alive, on or on its way. */
export const isAlive = ({state}: Server) => state === 'ON' || state === 'STARTING' || state === 'STOPPING'
/** Why it isn't up, if it isn't because someone turned it off. */
export const whyDown = ({install, error, state, problem}: Server) => install === 'FAILED' ? error : state === 'OFF' ? problem : undefined

export interface Step { name: string, value: string, of?: string, part?: number, whole?: number }
/** Where the installation or the update of the modpack is, in words. Without `whole`, it isn't known how much is left. */
export function installing({install, busy, progress, copying, bringing}: Pick<Server, 'install' | 'busy' | 'progress' | 'copying' | 'bringing'>): Step | undefined {
  if (install !== 'INSTALLING' && !(busy && progress)) return
  if (!progress) return {name: 'Preparando', value: copying || bringing ? 'Lendo os arquivos' : 'Procurando o arquivo'}
  const {done, total, setup} = progress
  if (setup) return {name: 'Último passo', value: 'Rodando o instalador'}
  const name = copying ? 'Copiando' : bringing ? 'Importando' : 'Baixando'
  return total ? {name, value: bytes(done), of: 'de ' + bytes(total), part: done, whole: total} : {name, value: bytes(done)}
}

/** The program and the version, like "Paper 1.21.11". */
export const kindOf = ({program, version}: Server) => (program + ' ' + version).trim()
/** The page open on this computer or on its network, where the address from outside may not even work. */
const NEAR = /^(localhost$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[)/
/** What the players type. Never the domain of the panel when the address of the machine is known: it may go through something that only lets pages in, like Cloudflare. */
export const addressOf = ({port, internal}: Pick<Server, 'port' | 'internal'>, machine: string | undefined, page: string) => (internal ? '127.0.0.1' : NEAR.test(page) ? page : machine || page) + ':' + port
export function useAddress() {
  const {state} = useServers()
  return (server: Pick<Server, 'port' | 'internal'>) => addressOf(server, state?.address, location.hostname)
}
