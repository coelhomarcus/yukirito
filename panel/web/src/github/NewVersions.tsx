import {LoaderCircle, RefreshCw} from 'lucide-react'
import {useNavigate} from 'react-router'
import {FOLLOWED} from '../address'
import {useServers} from '../state'
import {Button, Note} from '../ui'

/** On top of the list of servers, while a repository has a newer version or is taking its servers to one. @param told the ids of those that already say it in their own network */
export function NewVersions({told}: {told: string[]}) {
  const {state} = useServers(), navigate = useNavigate()
  return state?.projects?.filter(({id}) => !told.includes(id)).map(({id, name, next, doing}) => doing ? <Note key={id} icon={LoaderCircle} turning role="status">{name}: {doing}</Note>
    : next && <Note key={id} icon={RefreshCw} role="status" act={<Button small onClick={() => navigate(FOLLOWED)}>Ver o que mudou</Button>}>Saiu a versão {next} de {name}.</Note>)
}
