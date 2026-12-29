/** Only so many pieces of work at a time. The others wait in line. */
export function turns(most: number) {
  let free = most
  const line: (() => void)[] = []
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (free > 0) free--
    else await new Promise<void>(ready => line.push(ready))
    try {
      return await work()
    } finally {
      const next = line.shift()
      if (next) next()
      else free++
    }
  }
}
