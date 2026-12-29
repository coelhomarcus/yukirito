// Administração, GitHub: the repositories with servers here, their versions, and the account that lets the private ones be read.
import {CircleAlert, ExternalLink, LoaderCircle, Plus, RefreshCw, Unlink, WifiOff} from 'lucide-react'
import {useEffect, useRef, useState} from 'react'
import {Link, useNavigate, useSearchParams} from 'react-router'
import {Markdown} from '../addons/Description'
import {FOLLOWED, GITHUB, repositoryPath, serverPath} from '../address'
import {api} from '../api/client'
import type {Edition, Followed} from '../api/types'
import {refresh, useWatch} from '../api/watch'
import {Mark} from '../marks/Mark'
import {useBusy} from '../servers/actions'
import {status, useServers} from '../state'
import {ask, attempt, Block, Button, Choice, Dot, Empty, Failed, Glyph, Heading, Loading, More, Note, Tag} from '../ui'
import {buttonLook, DIVIDED, NAME} from '../ui/looks'
import {ago} from '../words'
import {Connect} from './Connect'
import {Update} from './Update'

export function GitHubPage() {
  const navigate = useNavigate(), {data, error} = useWatch('projects', {}, answer => answer?.projects.some(one => one.doing) ? 1500 : 30_000), returning = useReturn()
  if (returning) return <><Heading title="GitHub"/><div role="status" className="text-center"><Loading/><p className="-mt-4">Conectando o GitHub.</p></div></>
  return <><Heading title="GitHub" about="Os repositórios que têm servidores aqui. Nada muda sozinho: quando sai uma versão nova, é você que atualiza."><Button look={data?.projects.some(one => one.next && !one.doing) ? undefined : 'main'} icon={Plus} onClick={() => navigate(GITHUB)}>Criar do GitHub</Button></Heading>
    <div className="grid grid-cols-1 gap-gap">{!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : data.projects.length ? data.projects.map(one => <Repository key={one.id} project={one}/>) : <Block title="Repositórios"><Empty>Nenhum tem servidores aqui ainda.</Empty></Block>}<Account/></div></>
}

/** GitHub comes back here twice: with the App made, when it goes on to choose the repositories, and with them chosen. */
function useReturn() {
  const [address] = useSearchParams(), navigate = useNavigate(), code = address.get('code'), given = address.get('state'), chosen = address.has('installation_id'), done = useRef(false), [returning, setReturning] = useState(!!code && !!given || chosen)
  useEffect(() => {
    if (!returning || done.current) return
    done.current = true
    if (chosen) {
      void refresh('github', 'repositories')
      navigate(GITHUB, {replace: true})
      return
    }
    navigate(FOLLOWED, {replace: true}) //the code only counts once
    void attempt(async () => {
      const {choose} = await api('connectedgithub', {code: code!, state: given!})
      location.assign(choose!)
    }).then(good => { if (!good) setReturning(false) })
  }, [])
  return returning
}

function Repository({project}: {project: Followed}) {
  const {id, name, repository, branch, next, now, looked, silent, error, doing, servers, missing} = project, {state} = useServers(), navigate = useNavigate(), [busy, work] = useBusy(), [open, setOpen] = useState<Edition>()
  const mixed = new Set(servers.map(one => one.version)).size > 1, newest = next || now //an update that stopped in the middle leaves them in different versions
  const act = (path: 'lookproject' | 'dropproject') => work(async () => { await api(path, {project: id}); await refresh('projects', 'state') })
  async function drop() {
    if (await ask(`Deixar de seguir ${name}?`, 'Os servidores ficam como estão, com tudo o que têm. Eles só não recebem mais versões deste repositório.', 'Deixar de seguir')) await act('dropproject')
  }
  return <Block title={<>{name} <small className="text-md text-faint max-md:block md:ml-1.5">{repository}</small></>} aside={<More title={'Mais de ' + name}><Choice icon={RefreshCw} disabled={busy || !!doing} onClick={() => act('lookproject')}>Procurar versão nova</Choice><Choice icon={ExternalLink} onClick={() => window.open('https://github.com/' + repository, '_blank', 'noreferrer')}>Abrir no GitHub</Choice><Choice icon={Unlink} bad disabled={busy || !!doing} onClick={drop}>Deixar de seguir</Choice></More>}>
    {error && !doing && !open && <Note className="mb-4" tone="bad" icon={CircleAlert} role="status">{error}</Note>}
    {silent && <Note className="mb-4" tone="warn" icon={WifiOff} role="status">{silent}</Note>}
    {doing ? <Note className="mb-4 bg-raised" icon={LoaderCircle} turning role="status">{doing}</Note> : next ? <News next={next} branch={branch} open={() => setOpen(next)}/>
      : <p className="mb-3 text-soft">{now && !mixed && <>Todos na versão <b className="font-medium text-ink wrap-anywhere">{now.label}</b>, a mais nova{branch && ` da branch ${branch}`}. </>}<span className="text-faint">{looked ? `Procurado ${ago(looked)}.` : 'Procurando.'}</span></p>}
    <ul className="border-t border-line">{servers.map(({id, label, version}) => {
      const server = state?.servers.find(one => one.id === id), [mood, said] = server ? status(server) : []
      return server && <li key={id} className={DIVIDED + ' flex min-h-14 items-center gap-3.5 py-2'}><Mark software={server.software} size={32}/><Link className={NAME + ' min-w-0 flex-1 wrap-anywhere'} to={serverPath(id)}>{server.name}</Link><span className="flex items-center gap-2 text-md text-soft max-md:sr-only"><Dot mood={mood!}/>{said}</span><span className="min-w-26 text-right"><Tag tone={mixed && version !== newest?.id ? 'busy' : undefined}>{label}</Tag></span></li>
    })}
      {!doing && missing.map(key => <li key={key} className={DIVIDED + ' flex min-h-14 items-center gap-3.5 py-2'}><Glyph className="size-8" size={16} icon={Plus}/><p className="min-w-0 flex-1 wrap-anywhere">{key}<small className="block text-md text-faint">Está no repositório, e não foi criado aqui</small></p><Button small onClick={() => navigate(repositoryPath(repository) + '?falta=' + id)}>Criar</Button></li>)}</ul>
    {open && <Update project={project} next={open} close={() => setOpen(undefined)}/>}</Block>
}

/** What its author wrote about the new version. */
const News = ({next: {label, at, notes}, branch, open}: {next: Edition, branch: string, open: () => void}) => <div className="mb-4 rounded-[20px] bg-raised p-4.5"><div className="flex items-center gap-4 max-md:flex-wrap"><div className="min-w-0 flex-1"><h3 className="text-lg tracking-name wrap-anywhere">Saiu a versão {label}</h3><p className="text-md text-faint">{ago(at)}{branch && `, na branch ${branch}`}</p></div><Button look="main" className="max-md:w-full" onClick={open}>Ver e atualizar</Button></div>
  <div className="mt-3 max-w-[75ch]">{notes.trim() ? <Markdown text={notes}/> : <p className="text-faint">Quem publicou não disse o que mudou.</p>}</div></div>

function Account() {
  const {data, error} = useWatch('github', {}, 60_000), [busy, work] = useBusy()
  async function drop() {
    if (await ask('Desconectar o GitHub?', 'O Yukirito não lê mais os repositórios privados, e os servidores deles param de receber versões. Para apagar o acesso também no GitHub, apague o App nas configurações da sua conta de lá.', 'Desconectar')) await work(async () => { await api('dropgithub', {}); await refresh('github', 'repositories') })
  }
  return <Block title="Conta do GitHub" aside={data?.connected && <><a className={buttonLook({small: true})} href={data.choose} target="_blank" rel="noreferrer">Escolher repositórios<ExternalLink size={15} aria-hidden/></a><Button small look="risky" disabled={busy} onClick={drop}>Desconectar</Button></>}>
    {!data ? error ? <p className="text-red">{error.message}</p> : <Loading/> : data.connected ? <p className="max-w-[75ch] text-soft">Conectado como <b className="font-medium text-ink">{data.owner}</b>. O Yukirito só lê os repositórios que você escolheu, e nunca escreve neles.</p>
      : <Connect>Só é preciso para repositórios privados. O GitHub cria um App seu, que só lê os que você escolher lá.</Connect>}</Block>
}
