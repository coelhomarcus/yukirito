import {ShieldCheck} from 'lucide-react'
import {api} from '../api/client'
import {Block, Field, Heading, Password, Sheet, tell} from '../ui'
import './account.css'

/** What one signs in to the panel with. */
export const AccountPage = ({user}: {user: string}) => <main><Heading title="Conta"/><div className="mine halves">
  <div><Block title="Usuário"><div className="who"><i className="letter" aria-hidden>{user.slice(0, 1).toUpperCase()}</i><div><b>{user}</b><p className="faint">Controla todos os servidores.</p></div></div></Block>
    <Block title="Aplicativo autenticador"><p className="on"><ShieldCheck size={18} aria-hidden/>Ligado</p><p className="soft">Cada entrada pede os 6 números que ele mostra. Perdeu o celular? No contêiner do painel, <code>java -jar panel.jar redefinir</code> apaga a conta, e você cria outra. Os servidores ficam como estão.</p></Block></div>
  <Block title="Trocar a senha"><Sheet<'current' | 'next'> text="As outras sessões abertas com a sua conta serão encerradas." verb="Trocar a senha" send={async (values, form) => {
    await api('password', values)
    form.reset()
    tell('Senha trocada.', true)
  }}>
    <input type="text" autoComplete="username" value={user} readOnly hidden/>{/* so that the password manager knows whose it is */}
    <Field label="Senha atual"><Password name="current" required autoComplete="current-password"/></Field>
    <Field label="Senha nova" hint="Pelo menos 8 caracteres."><Password name="next" required autoComplete="new-password" minLength={8}/></Field>
  </Sheet></Block>
</div></main>
