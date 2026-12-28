import {keepPreviousData, QueryClient, useQuery} from '@tanstack/react-query'
import {api} from './client'
import type {Calls} from './types'

/** Com a aba escondida nada é pedido, e ao voltar para ela se pede na hora. */
export const queries = new QueryClient({
  defaultOptions: {queries: {retry: false, networkMode: 'always', refetchOnWindowFocus: 'always', refetchOnReconnect: 'always', refetchIntervalInBackground: false}}
})

/**
 * Mantém algo em dia: pede, espera `every` milissegundos depois da resposta e pede de novo, também depois de um erro.
 * `every` pode ser uma função da última resposta, para pedir mais vezes enquanto algo é feito.
 * Enquanto a chave muda, como numa busca, fica a resposta anterior, com `isPlaceholderData`.
 */
export function useLive<T>(key: readonly unknown[], load: (signal: AbortSignal) => Promise<T>, every: number | ((answer?: T) => number), enabled = true) {
  return useQuery({queryKey: key, queryFn: ({signal}) => load(signal), refetchInterval: typeof every === 'number' ? every : query => every(query.state.data as T | undefined), enabled, placeholderData: keepPreviousData})
}

export const useWatch = <P extends keyof Calls>(path: P, body: Calls[P][0], every: number | ((answer?: Calls[P][1]) => number), enabled = true) =>
  useLive<Calls[P][1]>([path, body], signal => api(path, body, signal), every, enabled)

/** Põe na tela o que outro pedido já respondeu. O que ainda estava a caminho é velho e não vale mais. */
export async function put<T>(key: readonly unknown[], answer: T) {
  await queries.cancelQueries({queryKey: key, exact: true})
  queries.setQueryData(key, answer)
}

/** Pede de novo, agora, tudo que começa com esta chave. */
export const refresh = (...paths: (keyof Calls)[]) => Promise.all(paths.map(path => queries.invalidateQueries({queryKey: [path]})))
