import {ArrowRight, FolderGit2, SlidersHorizontal} from 'lucide-react'
import {useState, type FormEvent} from 'react'
import {Link, useNavigate} from 'react-router'
import {HOME, repositoryPath} from '../address'
import {useWatch} from '../api/watch'
import {Back, Block, Button, Empty, Heading, Input, Loading, SearchBox, Tag} from '../ui'
import {buttonLook, DIVIDED, LINK} from '../ui/looks'
import {Connect} from './Connect'

const GUIDE = 'https://github.com/coelhomarcus/yukirito/tree/main/examples/network'

/** Where the servers come from: one of the repositories that the panel reads, or the address of any public one. */
export function Choose() {
  const navigate = useNavigate(), [text, setText] = useState(''), [wrong, setWrong] = useState(false), {data: connection} = useWatch('github', {}, 60_000)
  function send(event: FormEvent) {
    event.preventDefault()
    const path = repositoryPath(text)
    path ? navigate(path) : setWrong(true)
  }
  return <><Back to={HOME}>Servidores</Back>
    <Heading title="Criar do GitHub" about={<>Um repositório com o arquivo <b className="font-medium text-ink">yukirito.json</b> diz quais são os servidores e de onde vêm os arquivos. Quando sair uma versão nova nele, você atualiza com um botão. <a className={LINK} href={GUIDE} target="_blank" rel="noreferrer">Como montar o meu</a></>}/>
    {connection && <Block className="mb-gap" title="Seus repositórios" note={connection.owner} aside={connection.connected && <a className={buttonLook({small: true})} href={connection.choose} target="_blank" rel="noreferrer"><SlidersHorizontal size={16} aria-hidden/>Escolher no GitHub</a>}>
      {connection.connected ? <Mine/> : <Connect>Para usar um repositório privado, conecte o GitHub. Você escolhe lá quais o Yukirito pode ler, e ele nunca escreve em nenhum.</Connect>}</Block>}
    <Block title="Outro repositório público"><form className="flex gap-2.5 max-md:flex-wrap" onSubmit={send}><Input aria-label="Endereço do repositório" aria-invalid={wrong} aria-describedby={wrong ? 'wrong' : undefined} required autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="https://github.com/dono/nome" value={text} onChange={event => { setText(event.target.value); setWrong(false) }}/><Button className="min-h-11! max-md:w-full" type="submit" disabled={!text.trim()}>Continuar</Button></form>
      {wrong && <p className="mt-2 text-red" id="wrong" role="alert">Cole o endereço do repositório no GitHub, ou escreva dono/nome.</p>}</Block></>
}

/** The ones chosen on GitHub. */
function Mine() {
  const [search, find] = useState(''), {data, error} = useWatch('repositories', {}, 60_000), all = data?.repositories, found = all?.filter(one => (one.name + ' ' + one.description).toLowerCase().includes(search.toLowerCase()))
  if (!all || !found) return error ? <p className="text-red" role="alert">{error.message}</p> : <Loading/>
  if (!all.length) return <Empty>Nenhum ainda. Em Escolher no GitHub, marque os que o Yukirito pode ler.</Empty>
  return <>{all.length > 6 && <SearchBox className="mb-2 w-full" label="Procurar repositório" value="" find={find}/>}
    {found.length ? <ul>{found.map(one => <li key={one.name} className={DIVIDED}><Link className="group -mx-3 flex min-h-16 items-center gap-3.5 rounded-field px-3 py-2.5 transition-colors hover:bg-raised" to={repositoryPath(one.name)!}><FolderGit2 className="flex-none text-faint" size={20} aria-hidden/><span className="min-w-0 flex-1"><b className="block leading-tight font-medium wrap-anywhere">{one.name}</b>{one.description && <small className="mt-0.5 block text-md text-faint wrap-anywhere">{one.description}</small>}</span>{one.private && <Tag>Privado</Tag>}<ArrowRight className="flex-none text-faint group-hover:text-ink" size={18} aria-hidden/></Link></li>)}</ul> : <Empty>Nenhum com esse nome.</Empty>}</>
}
