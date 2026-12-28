// O que a busca geral acha sem perguntar a ninguém.

/** Sem acento e em minúsculas, para "moderacao" achar Moderação. */
export const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export interface Findable { name: string, also?: string }

/** Os que têm todas as palavras da busca, em qualquer ordem. Primeiro os que começam com ela, depois os que a têm no nome. */
export function sift<T extends Findable>(all: readonly T[], search: string): T[] {
  const text = plain(search.trim()), words = text.split(/\s+/).filter(Boolean)
  const rank = (one: T) => {
    const name = plain(one.name), whole = name + ' ' + plain(one.also || '')
    return !words.every(word => whole.includes(word)) ? 0 : name.startsWith(text) ? 3 : words.every(word => name.includes(word)) ? 2 : 1
  }
  return all.map(one => [one, rank(one)] as const).filter(([, points]) => points).sort((a, b) => b[1] - a[1]).map(([one]) => one)
}
