import {SQL} from 'bun'

const PORT = 5432

/** Reads DATABASE_URL as hosts give it: postgresql://user:password@host:port/database?sslmode=require */
export function read(address: string) {
  try {
    const url = new URL(address.trim()), name = decodeURIComponent(url.pathname.slice(1))
    if (!/^postgres(ql)?:$/.test(url.protocol) || !url.hostname || !url.username || !name) throw 0
    //the rest of what may come after the ? is of other programs, and the database would refuse it
    return {host: url.hostname, port: Number(url.port) || PORT, user: decodeURIComponent(url.username), password: decodeURIComponent(url.password), name, ssl: url.searchParams.get('sslmode') ?? 'prefer'}
  } catch { //without the cause, which would print the password
    throw Error('DATABASE_URL inválida. O formato é postgresql://usuario:senha@servidor:5432/banco, e símbolos na senha precisam vir codificados (@ vira %40)')
  }
}

/** @param most how many connections at the same time */
export function connect(address: string, most: number, patience = 10) {
  const {host, port, user, password, name, ssl} = read(address)
  return new SQL(`postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(name)}?sslmode=${encodeURIComponent(ssl)}`, {
    max: most, connectionTimeout: patience, idleTimeout: 60, connection: {application_name: 'yukirito'}
  })
}
