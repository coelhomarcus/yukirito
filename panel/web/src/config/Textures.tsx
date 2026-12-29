import {Fingerprint, RefreshCw} from 'lucide-react'
import {useState} from 'react'
import {api} from '../api/client'
import type {Server, Textures} from '../api/types'
import {put, refresh, useWatch} from '../api/watch'
import {isRunning} from '../state'
import {Block, Button, Failed, Field, Hint, Input, Loading, Pending, tell, Toggle} from '../ui'
import {said, useDraft} from './changes'

/** The resource pack that who joins receives. */
export function TexturesPage({server}: {server: Server}) {
  const {data, error} = useWatch('textures', {server: server.id}, 15_000)
  return data ? <Form server={server} now={data}/> : error ? <Failed>{error.message}</Failed> : <Loading/>
}

function Form({server, now}: {server: Server, now: Textures}) {
  const {value, touched, busy, set, drop, save} = useDraft<Textures>(now), [failed, setFailed] = useState(''), {link, needed, prompt} = value, some = !!link.trim()
  /** Everything goes together, since the link is downloaded again to be checked. */
  const send = () => save(async () => {
    setFailed('')
    try {
      put(['textures', {server: server.id}], await api('settextures', {server: server.id, link: link.trim(), needed, prompt}))
    } catch (e) {
      setFailed((e as Error).message)
      return false
    }
    tell(said(isRunning(server)), true)
    await refresh('state', 'options')
    return true
  })
  return <><Block title="Pacote de texturas">
      <div className="grid grid-cols-1 gap-5 pt-1">
        <Field label="Link do .zip" hint={failed ? <Hint bad>{failed}</Hint> : 'Precisa ser o de download direto, com https://. Vazio, o servidor não manda nenhum.'}><Input type="url" inputMode="url" autoComplete="off" spellCheck={false} placeholder="https://" value={link} disabled={busy} onChange={event => { set({link: event.target.value}); setFailed('') }}/></Field>
        {some && prompt !== undefined && <Field label="Aviso ao entrar" hint="O que o jogador lê quando o Minecraft pergunta se quer baixar. Pode ficar vazio."><Input maxLength={200} autoComplete="off" value={prompt} disabled={busy} onChange={event => set({prompt: event.target.value})}/></Field>}</div>
      {some && needed !== undefined && <div className="mt-2"><Toggle name="Obrigatório" on={needed} disabled={busy} change={() => set({needed: !needed})}>{needed ? 'Quem recusa o pacote não entra.' : 'Quem recusa o pacote joga com as texturas normais.'}</Toggle></div>}</Block>
    {now.link && !touched.length && <Block className="mt-gap" title="Código de verificação" aside={<Button small icon={RefreshCw} disabled={busy} onClick={send}>{busy ? 'Conferindo' : 'Conferir de novo'}</Button>}>
      <p className="max-w-[75ch] text-soft">É por ele que o Minecraft sabe se o pacote é o certo e se mudou. O painel baixa o arquivo do link e preenche sozinho. Trocou o arquivo no mesmo link? Confira de novo.</p>
      <p className="mt-3 flex items-center gap-2.5 text-md wrap-anywhere text-ink"><Fingerprint className="flex-none text-faint" size={16} aria-hidden/>{now.sum || 'Falta: confira de novo.'}</p></Block>}
    {(touched.length > 0 || busy) && <Pending busy={busy} drop={() => { drop(); setFailed('') }} save={() => void send()}>{busy ? 'Baixando o pacote para conferir.' : undefined}</Pending>}</>
}
