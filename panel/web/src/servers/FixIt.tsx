// The button next to why a server doesn't start: it changes what is wrong and turns it on. Nothing is done without the press.
import {Wrench} from 'lucide-react'
import {Link} from 'react-router'
import {serverPath} from '../address'
import {api} from '../api/client'
import type {Server} from '../api/types'
import {isReady} from '../state'
import {ask, Button} from '../ui'
import {buttonLook} from '../ui/looks'
import {size} from '../words'
import {useBusy} from './actions'

export function FixIt({server, fix}: {server: Server, fix: NonNullable<Server['fix']>}) {
  const [busy, work] = useBusy(), {id, name} = server
  if (fix.kind === 'MEMORY' && !fix.memory) return <Link className={buttonLook()} to={serverPath(id, 'configuracoes/memoria')}>Ver a memória RAM</Link>
  const start = () => api('power', {server: id, action: 'start'})
  async function press() {
    switch (fix.kind) {
      case 'JAVA': return work(() => api('change', {server: id, java: fix.java}).then(start), `Agora com o Java ${fix.java}. Ligando.`)
      case 'MEMORY': return work(() => api('change', {server: id, memory: fix.memory!}).then(start), `Agora com ${size(fix.memory!)} de RAM. Ligando.`)
      case 'PORT': return await ask(`Mudar a porta de ${name} para ${fix.port}?`, server.internal ? 'Troque também na configuração do proxy, que ainda leva à porta de antes.' : 'O endereço muda: quem joga precisa do novo.', 'Mudar e ligar', false) && work(() => api('change', {server: id, port: fix.port}).then(start), `Agora na porta ${fix.port}. Ligando.`)
      case 'EULA': return await ask('Aceitar a EULA do Minecraft?', 'Está em minecraft.net/eula. Sem ela, o servidor não liga.', 'Aceitar e ligar', false) && work(() => api('eula', {server: id}).then(start), 'EULA aceita. Ligando.')
      case 'PROGRAM': return work(() => api('reinstall', {server: id, start: true}), 'Reinstalando. Liga sozinho no fim.')
      case 'FLAGS': return await ask('Tirar todas as opções do Java?', 'As que você escreveu em Configurações, Programa saem. A RAM continua a mesma.', 'Tirar e ligar', false) && work(() => api('change', {server: id, flags: ''}).then(start), 'Sem opções do Java. Ligando.')
    }
  }
  return <Button icon={Wrench} disabled={busy || !isReady(server)} onClick={press}>{fix.kind === 'JAVA' ? `Usar o Java ${fix.java} e ligar` : fix.kind === 'MEMORY' ? `Dar ${size(fix.memory!)} de RAM e ligar` : fix.kind === 'PORT' ? `Usar a porta ${fix.port}` : fix.kind === 'EULA' ? 'Aceitar a EULA' : fix.kind === 'PROGRAM' ? 'Reinstalar e ligar' : 'Tirar as opções do Java'}</Button>
}
