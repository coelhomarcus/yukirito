import {api} from '../api/client'
import {refresh} from '../api/watch'
import {Block, Field, Halves, Heading, Letter, Password, Sheet, tell} from '../ui'
import {Authenticator} from './Authenticator'
import {Sessions} from './Sessions'

/** What one signs in to the panel with. */
export const AccountPage = ({user}: {user: string}) => <><Heading title="Conta"/><Halves>
  <div><Block title="Usuário"><div className="flex items-center gap-4"><Letter className="size-14 bg-pink-fill text-2xl text-white" of={user}/><div><b className="text-[18px] wrap-anywhere">{user}</b><p className="text-faint">Controla todos os servidores.</p></div></div></Block>
    <Authenticator/></div>
  <div><Block title="Trocar a senha"><Sheet<'current' | 'next'> text="As outras sessões abertas com a sua conta serão encerradas." verb="Trocar a senha" send={async (values, form) => {
    await api('password', values)
    form.reset()
    await refresh('sessions')
    tell('Senha trocada.', true)
  }}>
    <input type="text" autoComplete="username" value={user} readOnly hidden/>{/* so that the password manager knows whose it is */}
    <Field label="Senha atual"><Password name="current" required autoComplete="current-password"/></Field>
    <Field label="Senha nova" hint="Pelo menos 8 caracteres."><Password name="next" required autoComplete="new-password" minLength={8}/></Field>
  </Sheet></Block></div>
</Halves><div className="mt-gap"><Sessions/></div></>
