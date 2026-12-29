import type {SQL, TransactionSQL} from 'bun'
import {readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {connect} from './database'

// Brings the database to the version of the code, before anything else, so every deploy does it and nothing starts if it fails.
// Each file runs once, in order, all of it or nothing.

const FOLDER = join(import.meta.dir, '../migrations')
/** Any number, the same for everybody who migrates this database. */
const LOCK = 0x79756B69
const PATIENCE = 60_000

/** Waits for the database and brings it up to date, telling on the console how it went. */
export async function update(address: string) {
  let sql: SQL | undefined
  try {
    sql = connect(address, 1)
    await waitFor(sql)
    const count = await run(sql, FOLDER)
    console.log(count === 0 ? 'Banco de dados em dia.' : `Banco de dados atualizado: ${count} ${count === 1 ? 'migration nova' : 'migrations novas'}.`)
    return true
  } catch (e) {
    console.error('O banco de dados não foi atualizado: ' + (e as Error).message)
    return false
  } finally {
    await sql?.close({timeout: 0})
  }
}

/** The database may still be starting, or restarting. */
async function waitFor(sql: SQL) {
  const end = Date.now() + PATIENCE
  while (true) {
    try {
      await sql`SELECT 1`
      return
    } catch (e) {
      const {code = '', errno = ''} = e as {code?: string, errno?: string}
      if (!code.startsWith('ERR_POSTGRES_CONNECTION') && !/^(08|57P03)/.test(errno) || Date.now() > end) throw e
      console.log('Esperando o banco de dados...')
      await Bun.sleep(3000)
    }
  }
}

/** @return how many were applied */
export async function run(sql: SQL, folder: string) {
  let applied = 0
  for (const [id, name] of numbered(await readdir(folder))) if (await sql.begin(async part => apply(part, id, name, await Bun.file(join(folder, name)).text()))) applied++
  return applied
}

/** By number, only the .sql ones. */
export function numbered(names: string[]) {
  const files = new Map<number, string>()
  for (const name of names.filter(name => name.endsWith('.sql')).sort()) {
    if (!/^\d{4}_\w+\.sql$/.test(name)) throw Error('nome inválido de migration: ' + name)
    const id = Number(name.slice(0, 4)), same = files.get(id)
    if (same) throw Error(`duas migrations com o mesmo número: ${same} e ${name}`)
    files.set(id, name)
  }
  if (!files.size) throw Error('nenhuma migration')
  return files
}

async function apply(sql: TransactionSQL, id: number, name: string, text: string) {
  const checksum = sum(text)
  await sql.unsafe(`SET LOCAL client_min_messages = warning; SELECT pg_advisory_xact_lock(${LOCK}); CREATE TABLE IF NOT EXISTS migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`)
  const [before] = await sql`SELECT checksum FROM migrations WHERE id = ${id}`
  if (before) {
    if (before.checksum === checksum) return false
    throw Error(name + ' mudou depois de aplicada. Desfaça a mudança e crie uma migration nova')
  }
  await sql.unsafe(text).catch(e => { throw Error(`${name}: ${e.message}`) })
  await sql`INSERT INTO migrations (id, name, checksum) VALUES (${id}, ${name}, ${checksum})`
  console.log('Migration aplicada: ' + name)
  return true
}

/** Git may change the line ends. */
export const sum = (text: string) => new Bun.CryptoHasher('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex')
