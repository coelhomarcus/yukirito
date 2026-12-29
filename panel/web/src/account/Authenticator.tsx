import {ShieldCheck, Smartphone} from 'lucide-react'
import {useState} from 'react'
import {api} from '../api/client'
import {refresh} from '../api/watch'
import {Code, Scan} from '../door/Code'
import {Block, Button, Field, Modal, Password, Sheet, tell} from '../ui'

/** The app that shows the codes, and what changes it for another one. */
export function Authenticator() {
  const [open, setOpen] = useState(false)
  return <Block title="Aplicativo autenticador"><p className="mb-2 flex items-center gap-2 font-medium text-green"><ShieldCheck size={18} aria-hidden/>Ligado</p>
    <p className="text-soft">Cada entrada pede os 6 números que ele mostra. Vai mudar de celular, ou perdeu ele e ainda está dentro do painel? Troque aqui, só com a senha.</p>
    <Button className="mt-3.5" icon={Smartphone} onClick={() => setOpen(true)}>Trocar o aplicativo</Button>
    <p className="mt-4 text-md text-faint">Perdeu o celular e não consegue mais entrar? No contêiner do painel, <code className="text-ink wrap-anywhere">bun src/main.ts redefinir</code> apaga a conta, e você cria outra. Os servidores ficam como estão.</p>
    {open && <Change close={() => setOpen(false)}/>}</Block>
}

/** The one there was goes on working until the first code of the new one. */
function Change({close}: {close: () => void}) {
  const [fresh, setFresh] = useState<{secret: string, qr: string}>()
  return <Modal size="slim" title="Trocar o aplicativo autenticador" close={close}>{!fresh ? <Sheet<'current'> key="know" text="O aplicativo de agora continua valendo até você confirmar o novo." verb="Continuar" send={async values => setFresh(await api('newapp', values))}>
      <Field label="Senha do painel"><Password name="current" required autoFocus autoComplete="current-password"/></Field></Sheet>
    : <Sheet<'totp'> key="prove" text="Leia este código com o aplicativo novo, e digite os 6 números que ele mostrar. As outras sessões abertas serão encerradas." verb="Trocar o aplicativo" send={async values => {
      await api('confirmapp', values)
      await refresh('sessions')
      tell('Aplicativo trocado. Os códigos do antigo não valem mais.', true)
      close()
    }}><Scan {...fresh}/><Code first hint="Os 6 números que o aplicativo novo mostra agora."/></Sheet>}</Modal>
}
