import {Accounts} from './accounts'
import {Daemon} from './daemon'
import {connect} from './database'
import {update} from './migrations'
import {load} from './page'
import {Store} from './store'
import {serve} from './web'

// The panel, a web page. Runs apart from the daemon, so that updating it turns no server off.
// With "redefinir" it removes the accounts, for whoever lost the password or the phone.

const page = await load().catch(e => stop(e.message)) //without the page, there is nothing to open
const address = env('DATABASE_URL')
if (!await update(address)) process.exit(1)
const store = new Store(() => connect(address, 3, 5))

if (process.argv[2] === 'redefinir') {
  await store.removeAccounts()
  await store.log({user: 'console', kind: 'acesso', action: 'Apagou as contas do painel', detail: '', server: '', name: '', ip: 'local'})
  await store.close()
  console.log('As contas foram apagadas. Abra o painel: o código para criar outra vai aparecer no log dele.')
  process.exit(0)
}

const accounts = new Accounts(store), port = Number(env('PANEL_PORT', '8080'))
const web = await serve(page, accounts, store, new Daemon(env('DAEMON_URL', 'http://127.0.0.1:8090').replace(/\/$/, ''), env('DAEMON_TOKEN')), env('PANEL_HOST', '127.0.0.1'), port).catch(e => stop(`A porta ${port} não abriu: ${e.message}`))

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    web.stop()
    await store.close()
    process.exit(0)
  })
}
process.on('unhandledRejection', console.error) //nobody loses the panel because of one request
console.log(`Painel aberto na porta ${port}.`)
await accounts.needsSetup()

function env(name: string, normal?: string) {
  return process.env[name]?.trim() || normal || stop(`Falta a variável ${name}.`)
}

function stop(why: string): never {
  console.error(why)
  process.exit(1)
}
