/** The answer to a request that is not done, in the words the person sees. */
export class Refusal extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}
