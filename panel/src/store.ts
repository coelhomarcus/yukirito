import type {SQL} from 'bun'
import type {LogEntry, OpenSession} from '../web/src/api/types'

/** @property totpStep the last code that was accepted */
export interface Account { id: number, username: string, password: string, secret: string, totpStep: number }
/** From where somebody is in. @property browser in words */
export interface From { ip: string, browser: string }
/** What somebody did. `server` is the id of the one it was done to, empty for none, and `name` what that one was called then. */
export type Done = Omit<LogEntry, 'id' | 'at'>
/**
 * @property before only the ones older than this number, 0 for the last ones
 * @property search in the person, the action, the detail, the server or the address, empty for all
 * @property kind empty for all
 * @property server the id of one, empty for all
 */
export interface Search { before: number, search: string, kind: string, server: string }

/** The database didn't answer, or refused. */
export class StoreError extends Error {}

const DAYS = 7, PATIENCE = 30_000

/** The tables of the panel. */
export class Store {
  #sql: SQL

  /** @param open makes the connections, and again when they stop answering */
  constructor(readonly open: () => SQL) {
    this.#sql = open()
  }

  async isEmpty() {
    return !(await this.#ask(sql => sql`SELECT 1 FROM accounts LIMIT 1`)).length
  }

  /** @return false if somebody was faster */
  createFirst(username: string, password: string, secret: string, totpStep: number) {
    return this.#ask(sql => sql.begin(async part => {
      await part`LOCK TABLE accounts IN EXCLUSIVE MODE`
      return (await part`INSERT INTO accounts (username, password, totp_secret, totp_step) SELECT ${username}::text, ${password}::text, ${secret}::text, ${totpStep}::bigint WHERE NOT EXISTS (SELECT 1 FROM accounts)`).count === 1
    }))
  }

  async account(username: string) {
    return accountOf(await this.#ask(sql => sql`SELECT * FROM accounts WHERE lower(username) = lower(${username}::text)`))
  }

  /** @return with when it was last seen, 0 for one that never said from which browser it is */
  async ofSession(tokenHash: string) {
    const rows = await this.#ask<Rows>(sql => sql`SELECT a.*, s.seen_at, s.browser FROM accounts a JOIN sessions s ON s.account_id = a.id WHERE s.token_hash = ${tokenHash} AND s.expires_at > now()`), account = accountOf(rows)
    return account && {account, seen: rows[0]!.browser ? rows[0]!.seen_at.getTime() as number : 0}
  }

  async see(tokenHash: string, {ip, browser}: From) {
    await this.#ask(sql => sql`UPDATE sessions SET seen_at = now(), ip = ${ip}, browser = ${browser} WHERE token_hash = ${tokenHash}`)
  }

  /** The last used first. @param tokenHash of the one that asks */
  async sessions(account: number, tokenHash: string): Promise<OpenSession[]> {
    const rows = await this.#ask<Rows>(sql => sql`SELECT id, created_at, seen_at, ip, browser, token_hash = ${tokenHash}::text AS own FROM sessions WHERE account_id = ${account}::bigint AND expires_at > now() ORDER BY own DESC, seen_at DESC`)
    return rows.map(row => ({id: Number(row.id), since: row.created_at.getTime(), seen: row.seen_at.getTime(), ip: row.ip, browser: row.browser, own: row.own}))
  }

  /** @return false if the code was used in the meantime */
  async useCode(account: number, step: number) {
    return (await this.#ask(sql => sql`UPDATE accounts SET totp_step = ${step}::bigint WHERE id = ${account}::bigint AND totp_step < ${step}::bigint`)).count === 1
  }

  async setPassword(account: number, password: string) {
    await this.#ask(sql => sql`UPDATE accounts SET password = ${password} WHERE id = ${account}::bigint`)
  }

  /** @param totpStep of the code that proved that the app has it */
  async setSecret(account: number, secret: string, totpStep: number) {
    await this.#ask(sql => sql`UPDATE accounts SET totp_secret = ${secret}, totp_step = ${totpStep}::bigint WHERE id = ${account}::bigint`)
  }

  async addSession(tokenHash: string, account: number, {ip, browser}: From) {
    await this.#ask(sql => sql`DELETE FROM sessions WHERE expires_at < now()`)
    await this.#ask(sql => sql`INSERT INTO sessions (token_hash, account_id, expires_at, ip, browser) VALUES (${tokenHash}, ${account}::bigint, now() + make_interval(days => ${DAYS}::int), ${ip}, ${browser})`)
  }

  async endSession(tokenHash: string) {
    await this.#ask(sql => sql`DELETE FROM sessions WHERE token_hash = ${tokenHash}`)
  }

  /** @return false if there is no such one in this account */
  async endSessionOf(account: number, id: number) {
    return (await this.#ask(sql => sql`DELETE FROM sessions WHERE account_id = ${account}::bigint AND id = ${id}::bigint`)).count === 1
  }

  async endOtherSessions(account: number, tokenHash: string) {
    await this.#ask(sql => sql`DELETE FROM sessions WHERE account_id = ${account}::bigint AND token_hash <> ${tokenHash}`)
  }

  async removeAccounts() {
    await this.#ask(sql => sql`DELETE FROM accounts`)
  }

  async log({user, kind, action, detail, server, name, ip}: Done) {
    await this.#ask(sql => sql`INSERT INTO activity (username, kind, action, detail, server, server_name, ip) VALUES (${user}, ${kind}, ${action}, ${detail}, ${server}, ${name}, ${ip})`)
  }

  /** Newest first. */
  async entries({before, search, kind, server}: Search, count: number): Promise<LogEntry[]> {
    const rows = await this.#ask<Rows>(sql => sql`SELECT * FROM activity WHERE (${before}::bigint = 0 OR id < ${before}::bigint)
      AND strpos(lower(username || ' ' || action || ' ' || detail || ' ' || server_name || ' ' || ip), lower(${search}::text)) > 0
      AND (${kind}::text = '' OR kind = ${kind}::text) AND (${server}::text = '' OR server = ${server}::text) ORDER BY id DESC LIMIT ${count}::int`)
    return rows.map(row => ({id: Number(row.id), kind: row.kind, at: row.at.getTime(), user: row.username, action: row.action, detail: row.detail, server: row.server, name: row.server_name, ip: row.ip}))
  }

  async close() {
    await this.#sql.close({timeout: 5})
  }

  /** A connection that dropped silently must not hold a login for ever. */
  async #ask<T = Rows>(what: (sql: SQL) => PromiseLike<T>) {
    const sql = this.#sql
    let late: Timer | undefined
    try {
      return await Promise.race([what(sql), new Promise<never>((_, fail) => {
        late = setTimeout(() => {
          if (this.#sql === sql) this.#sql = this.open()
          sql.close({timeout: 0}).catch(() => {})
          fail(Error('sem resposta'))
        }, PATIENCE)
      })])
    } catch (e) {
      throw new StoreError((e as Error).message)
    } finally {
      clearTimeout(late)
    }
  }
}

type Rows = Record<string, any>[] & {count: number}
/** What the rest of the panel uses of it. */
export type Kept = Omit<Pick<Store, keyof Store>, 'open' | 'close'>

const accountOf = ([row]: Rows): Account | undefined => row && {id: Number(row.id), username: row.username, password: row.password, secret: row.totp_secret, totpStep: Number(row.totp_step)}
