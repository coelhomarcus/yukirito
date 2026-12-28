import {keepPreviousData, QueryClient, useQuery} from '@tanstack/react-query'
import {api} from './client'
import type {Calls} from './types'

/** With the tab hidden nothing is asked, and coming back to it asks at once. */
export const queries = new QueryClient({
  defaultOptions: {queries: {retry: false, networkMode: 'always', refetchOnWindowFocus: 'always', refetchOnReconnect: 'always', refetchIntervalInBackground: false}}
})

/**
 * Keeps something up to date: asks, waits `every` milliseconds after the answer and asks again, also after an error.
 * `every` can be a function of the last answer, to ask more often while something is being done.
 * While the key changes, as in a search, the previous answer stays, with `isPlaceholderData`.
 */
export function useLive<T>(key: readonly unknown[], load: (signal: AbortSignal) => Promise<T>, every: number | ((answer?: T) => number), enabled = true) {
  return useQuery({queryKey: key, queryFn: ({signal}) => load(signal), refetchInterval: typeof every === 'number' ? every : query => every(query.state.data as T | undefined), enabled, placeholderData: keepPreviousData})
}

export const useWatch = <P extends keyof Calls>(path: P, body: Calls[P][0], every: number | ((answer?: Calls[P][1]) => number), enabled = true) =>
  useLive<Calls[P][1]>([path, body], signal => api(path, body, signal), every, enabled)

/** Puts on the screen what another request already answered. What was still on its way is old and no longer counts. */
export async function put<T>(key: readonly unknown[], answer: T) {
  await queries.cancelQueries({queryKey: key, exact: true})
  queries.setQueryData(key, answer)
}

/** Asks again, now, for everything that starts with this key. */
export const refresh = (...paths: (keyof Calls)[]) => Promise.all(paths.map(path => queries.invalidateQueries({queryKey: [path]})))
