import {Field, Input} from '../ui'

/** The 6 numbers of the authenticator app. */
export const Code = ({hint, first}: {hint?: string, first?: boolean}) => <Field label="Código de 6 números" hint={hint || 'Aparece no seu aplicativo autenticador, como o Google Authenticator.'}>
  <Input className="tracking-[.25em]" name="totp" required autoFocus={first} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7}/></Field>

/** What the app reads, or the key for who can't. */
export const Scan = ({secret, qr}: {secret: string, qr: string}) => <><img className="mx-auto w-[190px] rounded-[18px] bg-white p-2.5" alt="Código QR para o aplicativo autenticador" src={'data:image/svg+xml,' + encodeURIComponent(qr)}/><p className="text-soft">Não consegue ler? Digite esta chave no aplicativo:</p><code className="text-center text-base wrap-anywhere">{secret.replace(/(.{4})(?=.)/g, '$1 ')}</code></>
