const WINDOW = 15 * 60_000

/** Whoever fails too often waits. */
export class Attempts {
  readonly #counts = new Map<string, {failures: number, since: number}>()

  /** @param most failures in 15 minutes */
  constructor(readonly most: number) {}

  isBlocked(key: string, now: number) {
    for (const [other, {since}] of this.#counts) if (now - since > WINDOW) this.#counts.delete(other)
    return (this.#counts.get(key)?.failures ?? 0) >= this.most
  }

  fail(key: string, now: number) {
    const count = this.#counts.get(key)
    if (count) count.failures++
    else this.#counts.set(key, {failures: 1, since: now})
  }

  clear(key: string) {
    this.#counts.delete(key)
  }
}
