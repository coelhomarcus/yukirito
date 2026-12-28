import {useEffect, useState} from 'react'
import {api} from '../api/client'
import {Brand} from '../shell/Brand'
import {Field, Input, Password, Sheet} from '../ui'

const User = ({first}: {first?: boolean}) => <Field label="Usuário"><Input name="user" required autoFocus={first} autoComplete="username" autoCapitalize="none" spellCheck={false}/></Field>
const Code = ({hint, first}: {hint?: string, first?: boolean}) => <Field label="Código de 6 números" hint={hint || 'Aparece no seu aplicativo autenticador, como o Google Authenticator.'}>
  <Input className="tracking-[.25em]" name="totp" required autoFocus={first} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7}/></Field>

/** The screen to sign in, or the one to create the first account. */
export function Door({stage, entered}: {stage: 'login' | 'setup' | 'in', entered: () => void}) {
  const [pending, setPending] = useState<{secret: string, qr: string}>()
  useEffect(() => { document.title = 'yukirito' }, [])
  return <div className="grid min-h-dvh content-center justify-items-center gap-6 px-4 py-8" data-door><p className="flex items-center gap-3.5 text-[26px] font-medium tracking-title"><Brand size={44}/></p>
    <div className="w-[min(440px,100%)] rounded-window bg-card px-8 pt-7 pb-8 max-md:px-5.5 max-md:py-6"><h1 className="mb-5 text-2xl">{stage === 'login' ? 'Entrar no painel' : pending ? 'Conectar o aplicativo' : 'Criar a sua conta'}</h1>
    {stage === 'login' ? <Sheet<'user' | 'password' | 'totp'> verb="Entrar" send={values => api('login', values).then(entered)}>
      <User first/><Field label="Senha"><Password name="password" required autoComplete="current-password"/></Field><Code/></Sheet>
    : !pending ? <Sheet<'code' | 'user' | 'password'> key="setup" text="Este painel ainda não tem dono. O código de instalação está no log do painel." verb="Continuar" send={async values => setPending(await api('setup', values))}>
      <Field label="Código de instalação"><Input name="code" required autoFocus autoComplete="off" spellCheck={false} placeholder="ABCD-EFGH-IJKL"/></Field><User/>
      <Field label="Senha" hint="Pelo menos 8 caracteres. Quem tem esta senha controla todos os servidores."><Password name="password" required autoComplete="new-password" minLength={8}/></Field></Sheet>
    : <Sheet<'totp'> key="confirm" text="Leia o código abaixo com um aplicativo autenticador, como o Google Authenticator. Ele vai pedir um número a cada entrada." verb="Criar conta" send={values => api('confirm', values).then(entered)}>
      <img className="mx-auto w-[190px] rounded-[18px] bg-white p-2.5" alt="Código QR para o aplicativo autenticador" src={'data:image/svg+xml,' + encodeURIComponent(pending.qr)}/><p className="text-soft">Não consegue ler? Digite esta chave no aplicativo:</p><code className="text-center text-base wrap-anywhere">{pending.secret.replace(/(.{4})(?=.)/g, '$1 ')}</code>
      <Code first hint="Os 6 números que o aplicativo mostra agora."/></Sheet>}</div>
  </div>
}
