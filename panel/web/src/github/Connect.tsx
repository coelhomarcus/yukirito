// Connecting GitHub: it makes an App from what the panel sends, comes back with a code, and then its owner chooses what the App can read.
import {useState, type FormEvent} from 'react'
import {api} from '../api/client'
import {useBusy} from '../servers/actions'
import {Button, Field, Input} from '../ui'
import {ADVANCED, Opens} from '../ui/Advanced'

/** Leaves for GitHub, with everything already filled in. @param organization whose the repositories are, or empty for whoever is there */
async function connect(organization: string) {
  const {url, manifest} = await api('connectgithub', {organization}), form = document.createElement('form'), field = document.createElement('input')
  Object.assign(form, {method: 'post', action: url, hidden: true})
  Object.assign(field, {type: 'hidden', name: 'manifest', value: manifest})
  form.append(field)
  document.body.append(form)
  form.submit()
}

/** What it is for, and the way to GitHub. */
export function Connect({children}: {children: string}) {
  const [busy, work] = useBusy(), [organization, setOrganization] = useState('')
  const send = (event: FormEvent) => { event.preventDefault(); void work(() => connect(organization.trim())) }
  return <form onSubmit={send}><div className="flex items-center gap-4 max-md:flex-wrap"><div className="min-w-0 flex-1 max-md:basis-full"><p className="max-w-[75ch] text-soft">{children}</p></div><Button className="max-md:w-full" type="submit" disabled={busy}>Conectar o GitHub</Button></div>
    <details className={ADVANCED + ' mt-2'}><summary><Opens/>Os repositórios são de uma organização</summary><Field label="Nome da organização no GitHub" hint="Só quem administra a organização consegue conectar."><Input shape="h-11 w-full max-w-120 rounded-field px-4" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={39} value={organization} onChange={event => setOrganization(event.target.value)}/></Field></details></form>
}
