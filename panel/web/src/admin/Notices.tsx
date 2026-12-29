// Administração, Avisos: what is told on Discord, for who isn't looking at the panel.
import {CircleAlert} from 'lucide-react'
import {useState, type FormEvent} from 'react'
import {api} from '../api/client'
import type {NoticeKind, Notices} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {useBusy} from '../servers/actions'
import {ask, Block, Button, Failed, Field, Heading, Hint, Input, Loading, Note, Toggle} from '../ui'

const KINDS: [kind: NoticeKind, name: string, about: string][] = [
  ['CRASH', 'Servidor caiu e não voltou', 'Depois das tentativas de ligar de novo, com o motivo. Se ele volta sozinho, não avisa.'],
  ['BACKUP', 'Backup falhou', 'Os da agenda, os feitos aqui no painel e os de antes de uma atualização.'],
  ['DISK', 'Disco da máquina enchendo', 'Quando sobra menos de 10% do espaço em disco.'],
  ['VERSION', 'Versão nova no GitHub', 'Dos repositórios que têm servidores aqui.']
]

export function NoticesPage() {
  const {data, error} = useWatch('notices', {}, 15_000)
  return <><Heading title="Avisos" about="O Yukirito escreve num canal do seu Discord quando algo precisa de você."/>
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : data.connected ? <Connected notices={data}/> : <Connect/>}</>
}

function Connect() {
  const [webhook, write] = useState(''), [failed, setFailed] = useState(''), [busy, setBusy] = useState(false)
  async function send(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setFailed('')
    try {
      await api('connectdiscord', {webhook})
      await refresh('notices')
    } catch (e) {
      setFailed((e as Error).message)
    }
    setBusy(false)
  }
  return <Block title="Conectar o Discord">
    <ol className="mb-5 grid max-w-[75ch] list-decimal gap-1 pl-5 text-soft marker:text-faint"><li>No Discord, abra <b className="font-medium text-ink">Editar canal</b> no canal que vai receber os avisos.</li><li>Em <b className="font-medium text-ink">Integrações</b>, <b className="font-medium text-ink">Webhooks</b>, crie um.</li><li>Clique em <b className="font-medium text-ink">Copiar URL do webhook</b> e cole aqui.</li></ol>
    <form className="grid grid-cols-1 gap-4" onSubmit={send}><Field label="URL do webhook" hint={failed ? undefined : 'Com ela, qualquer pessoa escreve no canal: não mostre para ninguém. Depois de salva, não aparece mais aqui.'}><Input required type="password" autoComplete="off" spellCheck={false} placeholder="https://discord.com/api/webhooks/" aria-invalid={!!failed || undefined} value={webhook} onChange={event => write(event.target.value)}/>{failed && <Hint bad>{failed}</Hint>}</Field>
      <Button className="w-fit max-md:w-full" type="submit" look="main" disabled={busy || !webhook.trim()}>{busy ? 'Conectando' : 'Conectar'}</Button></form></Block>
}

function Connected({notices: {name, kinds = [], error}}: {notices: Notices}) {
  const [busy, work] = useBusy()
  const run = (action: () => Promise<unknown>, done = '') => work(async () => { await action(); await refresh('notices') }, done)
  async function drop() {
    if (await ask('Desconectar o Discord?', 'O Yukirito para de avisar. O webhook continua existindo no Discord, e pode ser apagado lá.', 'Desconectar')) await run(() => api('dropdiscord', {}))
  }
  return <div className="grid grid-cols-1 gap-gap">
    {error && <Note className="" tone="bad" icon={CircleAlert} role="status">{error}</Note>}
    <Block title="Discord" aside={<><Button small disabled={busy} onClick={() => run(() => api('testdiscord', {}), 'Enviado. Veja no canal.')}>Enviar um teste</Button><Button small look="risky" disabled={busy} onClick={drop}>Desconectar</Button></>}><p className="max-w-[75ch] text-soft">Conectado{name && <> pelo webhook <b className="font-medium text-ink wrap-anywhere">{name}</b></>}. Quem lê o canal vê o nome dos servidores.</p></Block>
    <Block title="O que avisar">{KINDS.map(([kind, title, about]) => <Toggle key={kind} name={title} on={kinds.includes(kind)} disabled={busy} change={() => run(() => api('setnotices', {kinds: kinds.includes(kind) ? kinds.filter(one => one !== kind) : [...kinds, kind]}))}>{about}</Toggle>)}</Block></div>
}
