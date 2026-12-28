import {Link} from 'react-router'
import {serverPath} from '../address'
import {api} from '../api/client'
import type {GameOptions, Server} from '../api/types'
import {put, refresh, useWatch} from '../api/watch'
import {Listing} from '../listing/Listing'
import {isRunning} from '../state'
import {attempt, Block, Choices, Failed, Field, Halves, Heading, Input, Loading, Note, Pending, Select, tell, Toggle} from '../ui'
import {LINK} from '../ui/looks'
import {useDraft} from './changes'

/** What is turned on and off, with what on and off mean. */
const TOGGLES: Record<string, [name: string, on: string, off: string]> = {
  'white-list': ['Whitelist', 'Só entra quem está na lista, que fica em Jogadores.', 'Entra qualquer um que não foi banido.'],
  'online-mode': ['Só contas originais', 'A Mojang confere a conta de quem entra.', 'Entra qualquer um com qualquer nome, até o de um OP. Só deixe assim atrás de um proxy ou com um plugin de login.'],
  'force-gamemode': ['Voltar ao modo de jogo ao entrar', 'Quem entra volta sempre para o modo de cima.', 'Cada um continua no modo em que saiu.'],
  pvp: ['Jogador contra jogador (PvP)', 'Um jogador pode ferir o outro.', 'Ninguém fere outro jogador.'],
  'allow-flight': ['Deixar voar', 'Quem voa não é expulso.', 'Quem parece voar fora do Criativo é expulso, às vezes por lag ou por um mod.'],
  'allow-nether': ['Nether', 'Os portais do Nether funcionam.', 'Os portais do Nether não levam a lugar nenhum.'],
  'spawn-monsters': ['Monstros', 'Aparecem à noite e no escuro.', 'Não aparecem.'],
  'enable-command-block': ['Blocos de comando', 'Funcionam.', 'Não fazem nada.']
}
const NUMBERS: Record<string, [name: string, hint: string, least: number, most: number]> = {
  'max-players': ['Máximo de jogadores', 'Quantos cabem ao mesmo tempo.', 1, 10000],
  'view-distance': ['Até onde se vê, em chunks', 'Cada chunk tem 16 blocos. Mais longe usa mais RAM e processador.', 2, 32],
  'simulation-distance': ['Até onde o mundo se mexe, em chunks', 'Mais longe que isso de um jogador, bichos, plantações e redstone ficam parados.', 3, 32],
  'spawn-protection': ['Proteção em volta de onde se nasce, em blocos', 'Dentro dela só quem é OP constrói. Com 0, todos constroem.', 0, 1000]
}
const MODES = [['survival', 'Sobrevivência'], ['creative', 'Criativo'], ['adventure', 'Aventura'], ['spectator', 'Espectador']] as const
const LEVELS = [['peaceful', 'Pacífico'], ['easy', 'Fácil'], ['normal', 'Normal'], ['hard', 'Difícil']] as const
/** What changes right away, without a restart. */
const LIVE = ['gamemode', 'difficulty', 'white-list']

/** The options of the game, which are in server.properties. */
export function GamePage({server}: {server: Server}) {
  const {data, error} = useWatch('options', {server: server.id}, 15_000)
  return <><Heading title="Opções do Minecraft"/>
    {server.outdated && <Note tone="warn">Algo mudou e só vale depois de reiniciar.</Note>}
    {!data ? error ? <Failed>{error.message}</Failed> : <Loading/> : <Form server={server} values={data.values}/>}
    <p className="mt-4.5 text-md text-faint">O resto das opções fica no arquivo <Link className={LINK} to={serverPath(server.id, 'editar/server.properties')}>server.properties</Link>, que aparece depois da primeira vez que ele liga.</p></>
}

function Form({server, values}: {server: Server, values: GameOptions}) {
  const {value, touched, busy, set, drop, save} = useDraft<GameOptions>(values)
  const has = (key: string) => values[key] !== undefined
  const toggle = (key: string) => has(key) && <Toggle key={key} name={TOGGLES[key]![0]} on={value[key] === 'true'} change={() => set({[key]: value[key] === 'true' ? 'false' : 'true'})}>{TOGGLES[key]![value[key] === 'true' ? 1 : 2]}</Toggle>
  const number = (key: string) => has(key) && <Field key={key} label={NUMBERS[key]![0]} hint={NUMBERS[key]![1]}><Input inputMode="numeric" autoComplete="off" value={value[key]} onChange={event => set({[key]: event.target.value})}/></Field>
  function send() {
    for (const key of touched) {
      const [name, , least, most] = NUMBERS[key] || [], text = value[key]!.trim()
      if (name && (!/^\d{1,9}$/.test(text) || Number(text) < least! || Number(text) > most!)) return tell(`${name}: um número de ${least} a ${most}.`)
    }
    const waits = touched.some(key => !LIVE.includes(String(key))) || server.state !== 'ON'
    void save(async () => {
      const good = await attempt(async () => put(['options', {server: server.id}], await api('setoptions', {server: server.id, values: Object.fromEntries(touched.map(key => [key, value[key]!]))})), !isRunning(server) ? 'Salvo.' : waits ? 'Salvo. Vale quando o servidor reiniciar.' : 'Salvo, e já vale.')
      await refresh('state', 'players')
      return good
    })
  }
  return <><Listing server={server} motd={value.motd || ''} most={value['max-players'] || '0'} change={motd => set({motd})}/>
    <Halves className="mt-gap">
    <div>
      <Block title="Quem entra"><div className="grid grid-cols-1 gap-5 not-last:mb-2 empty:hidden">{number('max-players')}</div>{toggle('white-list')}{toggle('online-mode')}</Block>
    </div>
    <div>
      <Block title="Jogo"><div className="grid grid-cols-1 gap-5 not-last:mb-2 empty:hidden">
        <Field label="Modo de jogo de quem entra pela primeira vez"><Select options={MODES} value={value.gamemode as typeof MODES[number][0]} change={gamemode => set({gamemode})}/></Field>
        <Field group label="Dificuldade"><Choices label="Dificuldade" options={LEVELS} value={value.difficulty as typeof LEVELS[number][0]} change={difficulty => set({difficulty})}/></Field></div>
        {['force-gamemode', 'pvp', 'allow-flight'].map(toggle)}</Block>
      <Block title="Mundo"><div className="grid grid-cols-1 gap-5 not-last:mb-2 empty:hidden">{['view-distance', 'simulation-distance', 'spawn-protection'].map(number)}</div>{['allow-nether', 'spawn-monsters', 'enable-command-block'].map(toggle)}</Block>
    </div></Halves>
    {touched.length > 0 && <Pending busy={busy} drop={drop} save={send}/>}</>
}
