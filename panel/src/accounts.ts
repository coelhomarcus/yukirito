import {createHash, randomBytes, timingSafeEqual} from 'node:crypto'
import {Attempts} from './attempts'
import {hash, matches} from './passwords'
import {Refusal} from './refusal'
import type {Account, From, Kept} from './store'
import {check, newSecret} from './totp'
import {turns} from './turns'

const SHORTEST = 8, LONGEST = 200
/** How often it is written down that a session was used. */
const SEEN = 5 * 60_000, PROVING = 15 * 60_000
const WRONG = 'Usuário, senha ou código incorreto.', THERE_IS_ONE = 'O painel já tem uma conta. Entre com ela.'

/** A new session. The token only goes to the browser, the database keeps its hash. */
export interface Opened { username: string, token: string }

/** Who may come in: the first account, made with a code from the log, and the login with password and authenticator app. */
export class Accounts {
  readonly #perAddress = new Attempts(10)
  readonly #perUser = new Attempts(300)
  /** One at a time: checking a password is slow on purpose, and must neither fill the processor nor be tried many times at once. */
  readonly #one = turns(1)
  #setupCode?: string
  /** Between choosing a password and proving that the app works. */
  #pending?: {username: string, password: string, secret: string, until: number}

  /** Those that are changing the app, by the account, until the first code of the new one. */
  readonly #apps = new Map<number, {secret: string, until: number}>()

  constructor(readonly store: Kept) {}

  /** While there is no account, the code to make one is on the log: whoever reads the log owns the machine. */
  async needsSetup() {
    if (!await this.store.isEmpty()) {
      this.#setupCode = this.#pending = undefined
      return false
    }
    if (!this.#setupCode) {
      this.#setupCode = newSecret().slice(0, 12).replace(/(.{4})(?=.)/g, '$1-')
      console.log('O painel ainda não tem conta. Abra o painel e crie a sua com este código: ' + this.#setupCode)
    }
    return true
  }

  /** First step. Returns what the QR code needs. */
  setup(code: string, username: string, password: string, ip: string) {
    return this.#one(async () => {
      if (!await this.needsSetup()) throw new Refusal(409, THERE_IS_ONE)
      stop(this.#perAddress, ip)
      if (!same(this.#setupCode!, code.trim().toUpperCase())) {
        this.#perAddress.fail(ip, Date.now())
        throw new Refusal(403, 'Código de instalação incorreto. Ele está no log do painel.')
      }
      if (!/^[A-Za-z0-9_.-]{3,20}$/.test(username)) throw new Refusal(400, 'O usuário precisa ter de 3 a 20 letras, números, ponto, hífen ou _.')
      checkNew(password, username)
      const secret = newSecret()
      this.#pending = {username, password: await hash(password), secret, until: Date.now() + PROVING}
      return {username, secret}
    })
  }

  /** Second step: the first code of the app. */
  confirm(totp: string, from: From) {
    return this.#one(async () => {
      const pending = await this.needsSetup() ? this.#pending : undefined
      if (!pending || pending.until < Date.now()) throw new Refusal(409, 'A criação da conta expirou. Recarregue a página e comece de novo.')
      const step = this.#prove(pending.secret, totp, from.ip)
      if (!await this.store.createFirst(pending.username, pending.password, pending.secret, step)) throw new Refusal(409, THERE_IS_ONE)
      this.#setupCode = this.#pending = undefined
      return this.#open((await this.store.account(pending.username))!, from)
    })
  }

  login(username: string, password: string, totp: string, from: From) {
    const {ip} = from
    return this.#one(async () => {
      const user = username.toLowerCase()
      stop(this.#perAddress, ip)
      stop(this.#perUser, user)
      const account = await this.store.account(username), known = await matches(shorten(password), account?.password)
      const step = account && known ? check(account.secret, digits(totp), account.totpStep, Date.now()) : 0
      if (!account || !step || !await this.store.useCode(account.id, step)) {
        this.#perAddress.fail(ip, Date.now())
        this.#perUser.fail(user, Date.now())
        throw new Refusal(403, WRONG)
      }
      this.#perAddress.clear(ip)
      this.#perUser.clear(user)
      return this.#open(account, from)
    })
  }

  /** @return undefined if there is no such session */
  async of(token: string | undefined, from: From) {
    const found = token ? await this.store.ofSession(hashOf(token)) : undefined
    if (found && found.seen < Date.now() - SEEN) await this.store.see(hashOf(token!), from)
    return found?.account
  }

  sessions(account: Account, token: string) {
    return this.store.sessions(account.id, hashOf(token))
  }

  /** @param id of one, or none for all but the one that asks */
  async end(account: Account, token: string, id?: number) {
    if (id === undefined) return this.store.endOtherSessions(account.id, hashOf(token))
    if (!await this.store.endSessionOf(account.id, id)) throw new Refusal(404, 'Esta sessão já acabou.')
  }

  async logout(token: string) {
    await this.store.endSession(hashOf(token))
  }

  /** Everybody else who is in with this account has to come in again. */
  changePassword(account: Account, token: string, current: string, next: string, ip: string) {
    return this.#one(async () => {
      await this.#know(account, current, ip)
      checkNew(next, account.username)
      await this.store.setPassword(account.id, await hash(next))
      await this.store.endOtherSessions(account.id, hashOf(token))
    })
  }

  /** First step to change the authenticator app. The password is enough: who lost the phone is still in, and has no code. The one there was goes on working until the second step. */
  newApp(account: Account, current: string, ip: string) {
    return this.#one(async () => {
      await this.#know(account, current, ip)
      const secret = newSecret()
      this.#apps.set(account.id, {secret, until: Date.now() + PROVING})
      return secret
    })
  }

  /** Second step: the first code of the new app. Everybody else has to come in again. */
  confirmApp(account: Account, token: string, totp: string, ip: string) {
    return this.#one(async () => {
      const app = this.#apps.get(account.id)
      if (!app || app.until < Date.now()) throw new Refusal(409, 'A troca expirou. Comece de novo.')
      await this.store.setSecret(account.id, app.secret, this.#prove(app.secret, totp, ip))
      this.#apps.delete(account.id)
      await this.store.endOtherSessions(account.id, hashOf(token))
    })
  }

  async #know(account: Account, password: string, ip: string) {
    stop(this.#perAddress, ip)
    if (await matches(shorten(password), account.password)) return
    this.#perAddress.fail(ip, Date.now())
    throw new Refusal(403, 'A senha atual está incorreta.')
  }

  /** @return the step of the first code of an app */
  #prove(secret: string, totp: string, ip: string) {
    stop(this.#perAddress, ip)
    const step = check(secret, digits(totp), 0, Date.now())
    if (step) return step
    this.#perAddress.fail(ip, Date.now())
    throw new Refusal(403, 'Código incorreto. Confira se o relógio do celular está certo.')
  }

  async #open({id, username}: Account, from: From): Promise<Opened> {
    const token = randomBytes(32).toString('base64url')
    await this.store.addSession(hashOf(token), id, from)
    return {username, token}
  }
}

function stop(attempts: Attempts, key: string) {
  if (attempts.isBlocked(key, Date.now())) throw new Refusal(429, 'Muitas tentativas. Espere 15 minutos.')
}

function checkNew(password: string, username: string) {
  if (password.length < SHORTEST) throw new Refusal(400, `A senha precisa ter pelo menos ${SHORTEST} caracteres.`)
  if (password.length > LONGEST) throw new Refusal(400, `A senha pode ter no máximo ${LONGEST} caracteres.`)
  if (password.toLowerCase().includes(username.toLowerCase())) throw new Refusal(400, 'A senha não pode conter o usuário.')
  if (new Set(password).size < 5) throw new Refusal(400, 'A senha repete demais os mesmos caracteres.')
}

/** Nobody makes the server work on a book. */
const shorten = (password: string) => password.length > LONGEST ? '' : password
const digits = (code: string) => code.replace(/\s/g, '')
const hashOf = (token: string) => createHash('sha256').update(token).digest('hex')
/** In the same time whatever the letters are. */
const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())
