import type {Calls, Server, State} from '../web/src/api/types'
import type {Accounts, Opened} from './accounts'
import type {Daemon} from './daemon'
import {svg} from './qr'
import {Refusal} from './refusal'
import {Skins} from './skins'
import type {Account, Kept} from './store'
import {link} from './totp'

export type Path = keyof Calls
type Sent<P extends Path> = Calls[P][0]
/** The names in any of the shapes that a request can have. */
type Keys<T> = T extends unknown ? keyof T & string : never

/** What the page asked. The types say what it sends, but anybody can send anything: the daemon checks what goes to it. */
export class Asked<P extends Path = Path> {
  /** A new session, or an empty one to end the one there was. */
  session?: string

  /** @param who nobody, while not in yet */
  constructor(readonly path: P, readonly body: Sent<P>, readonly ip: string, readonly token = '', readonly who?: Account, readonly origin?: string, readonly browser = '') {}

  get account() {
    if (!this.who) throw new Refusal(401, 'Sua sessão acabou. Entre de novo.')
    return this.who
  }

  has(key: Keys<Sent<P>>) {
    return this.#value(key) != null
  }

  text(key: Keys<Sent<P>>) {
    const value = this.#value(key)
    if (value == null || typeof value === 'object') throw new Refusal(400, 'Pedido incompleto.')
    return String(value)
  }

  is(key: Keys<Sent<P>>) {
    return this.#value(key) === true
  }

  /** What is in a list, or the names of what is in an object. */
  list(key: Keys<Sent<P>>) {
    const value = this.#value(key)
    if (value == null || typeof value !== 'object') throw new Refusal(400, 'Pedido incompleto.')
    return Array.isArray(value) ? value.map(String) : Object.keys(value)
  }

  #value(key: string) {
    return Object.hasOwn(this.body, key) ? (this.body as Record<string, unknown>)[key] : undefined
  }
}

type Handler<P extends Path> = (asked: Asked<P>) => Promise<Calls[P][1]>
/** With a route missing, or one that the page doesn't know, this doesn't compile. */
type Routes = {[P in Path]: Handler<P>}

/** What the log can be filtered by. */
const KINDS = ['servidor', 'comando', 'arquivo', 'jogador', 'backup', 'acesso'] as const
type Kind = typeof KINDS[number]

const LOG_PAGE = 100
const POWER: Record<string, string> = {start: 'Ligou', stop: 'Desligou', restart: 'Reiniciou', kill: 'Encerrou à força', cancel: 'Cancelou o aviso de desligar ou reiniciar'}
/** With a warning in the chat, it only happens later. */
const LATER: Record<string, string> = {stop: 'Mandou desligar com aviso', restart: 'Mandou reiniciar com aviso'}
const PLAYERS: Record<string, string> = {op: 'Deu OP a', deop: 'Tirou o OP de', allow: 'Pôs na whitelist', disallow: 'Tirou da whitelist', kick: 'Expulsou', ban: 'Baniu', pardon: 'Desbaniu'}
/** Which things changed, without the values: a variable may be a password. */
const SETTINGS = {memory: 'memória RAM', java: 'Java', port: 'porta', internal: 'quem conecta', extra: 'portas extras', flags: 'opções do Java', environment: 'variáveis', again: 'o que faz quando desliga sozinho'} as const
const OPTIONS: Record<string, string> = {
  motd: 'mensagem', 'max-players': 'máximo de jogadores', gamemode: 'modo de jogo', 'force-gamemode': 'modo ao entrar', difficulty: 'dificuldade', pvp: 'PvP', 'allow-flight': 'voo', 'white-list': 'whitelist', 'online-mode': 'contas originais',
  'view-distance': 'distância que se vê', 'simulation-distance': 'distância que se mexe', 'spawn-protection': 'proteção do nascimento', 'allow-nether': 'Nether', 'spawn-monsters': 'monstros', 'enable-command-block': 'blocos de comando'
}

/** For whoever is not in yet. */
export const OPEN: ReadonlySet<string> = new Set<Path>(['session', 'setup', 'confirm', 'login'])

/** @param version of the page */
export function routesOf(accounts: Accounts, store: Kept, daemon: Daemon, version: string) {
  const skins = new Skins()
  /** What each server is called, for the log. The daemon knows them by the id. */
  const names = new Map<string, string>()

  async function state() {
    const answer = await daemon.ask<State>('state', {})
    for (const {id, name} of answer.servers) names.set(id, name)
    return {...answer, panel: version}
  }

  async function nameOf(server: string) {
    if (!names.has(server)) await state()
    return names.get(server) ?? server
  }

  /** What isn't of a single server. */
  const write = ({account, ip}: Asked<any>, kind: Kind, action: string, detail = '', server = '', name = '') => store.log({user: account.username, kind, action, detail: detail.replace(/[\x00-\x1f\x7f]/g, ' ').trim(), server, name, ip})
  const log = async (asked: Asked<any>, kind: Kind, action: string, detail = '', server = asked.text('server')) => write(asked, kind, action, detail, server, await nameOf(server))

  const pass = <P extends Path>({path, body}: Asked<P>) => daemon.ask<Calls[P][1]>(path, body)
  /** These ask others. */
  const slow = <P extends Path>({path, body}: Asked<P>) => daemon.ask<Calls[P][1]>(path, body, 60)

  /** One that the daemon does. It is written down only if it worked: most of the time it does not because of a typo. */
  const act = <P extends Path>(kind: Kind, words: (asked: Asked<P>) => [action: string, detail?: string]): Handler<P> => async asked => {
    const [action, detail] = words(asked), answer = await daemon.ask<Calls[P][1]>(asked.path, asked.body, 600)
    await log(asked, kind, action, detail)
    return answer
  }
  /** Who comes in, and how. */
  const access = <P extends Path>(action: string, detail: (answer: Calls[P][1]) => string = () => ''): Handler<P> => async asked => {
    const answer = await slow(asked)
    await write(asked, 'acesso', action, detail(answer))
    return answer
  }
  /** The daemon says which version it is, and not the page. */
  const leaveFor = <P extends 'upgrade' | 'switch'>(action: string): Handler<P> => async asked => {
    const {name, ...answer} = await daemon.ask<{name: string}>(asked.path, asked.body, 90)
    await log(asked, 'servidor', action, 'para ' + name)
    return answer
  }

  async function enter(asked: Asked<any>, {username, token}: Opened, action: string) {
    asked.session = token
    await store.log({user: username, kind: 'acesso', action, detail: '', server: '', name: '', ip: asked.ip})
    return {user: username}
  }

  /** Creates several servers at once, and each one is written down as if it had been made alone. */
  async function project<P extends 'createproject' | 'moreproject'>(asked: Asked<P>, project: (answer: Calls[P][1]) => string) {
    const before = new Set((await state()).servers.map(one => one.id))
    const answer = await daemon.ask<Calls[P][1]>(asked.path, {...asked.body, user: asked.account.username}, 90)
    for (const {id, program, version, proxy, origin} of (await state()).servers as Server[]) {
      if (before.has(id) || origin?.project !== project(answer)) continue
      await log(asked, 'servidor', 'Criou o servidor', `${`${program} ${version}`.trim()}, da ${origin.version} de ${origin.name}${asked.body.eula === true && !proxy ? ', e aceitou a EULA' : ''}`, id)
    }
    return answer
  }

  const routes: Routes = {
    // ---- accounts

    session: async ({who}) => who ? {stage: 'in', user: who.username} : {stage: await accounts.needsSetup() ? 'setup' : 'login'},
    setup: async asked => {
      const {username, secret} = await accounts.setup(asked.text('code'), asked.text('user'), asked.text('password'), asked.ip)
      return {secret, qr: svg(link(username, secret))}
    },
    confirm: async asked => enter(asked, await accounts.confirm(asked.text('totp'), asked), 'Criou a conta'),
    login: async asked => {
      const user = asked.text('user')
      try {
        return await enter(asked, await accounts.login(user, asked.text('password'), asked.text('totp'), asked), 'Entrou')
      } catch (e) {
        if (e instanceof Refusal) await store.log({user: /^[A-Za-z0-9_.-]{1,20}$/.test(user) ? user : '?', kind: 'acesso', action: 'Não conseguiu entrar', detail: '', server: '', name: '', ip: asked.ip})
        throw e
      }
    },
    logout: async asked => {
      await accounts.logout(asked.token)
      asked.session = ''
      return {}
    },
    password: async asked => {
      await accounts.changePassword(asked.account, asked.token, asked.text('current'), asked.text('next'), asked.ip)
      await write(asked, 'acesso', 'Trocou a senha')
      return {}
    },
    sessions: async asked => ({sessions: await accounts.sessions(asked.account, asked.token)}),
    endsession: async asked => {
      const id = asked.has('id') ? Number(asked.text('id')) : undefined
      if (id !== undefined && !Number.isSafeInteger(id)) throw new Refusal(400, 'Pedido inválido.')
      await accounts.end(asked.account, asked.token, id)
      await write(asked, 'acesso', id === undefined ? 'Encerrou as outras sessões' : 'Encerrou uma sessão')
      return {}
    },
    newapp: async asked => {
      const secret = await accounts.newApp(asked.account, asked.text('current'), asked.ip)
      return {secret, qr: svg(link(asked.account.username, secret))}
    },
    confirmapp: async asked => {
      await accounts.confirmApp(asked.account, asked.token, asked.text('totp'), asked.ip)
      await write(asked, 'acesso', 'Trocou o aplicativo autenticador')
      return {}
    },
    log: async asked => {
      const kind = asked.text('kind'), before = Number(asked.text('before'))
      if (kind && !KINDS.includes(kind as Kind)) throw new Refusal(400, 'Este tipo não existe.')
      if (!Number.isSafeInteger(before)) throw new Refusal(400, 'Pedido inválido.')
      const found = await store.entries({before, search: asked.text('search'), kind, server: asked.text('server')}, LOG_PAGE + 1)
      return {entries: found.slice(0, LOG_PAGE), more: found.length > LOG_PAGE}
    },

    // ---- the servers

    state,
    skin: asked => skins.of(asked.text('name')),
    usage: pass, exported: pass, dropexport: pass, software: pass, console: pass, commands: pass, details: pass, files: pass, file: pass, options: pass, textures: pass, icon: pass, players: pass, backups: pass, agenda: pass,
    uploaded: pass, dropupload: pass,
    versions: slow, addons: slow, search: slow, project: slow, news: slow, changes: slow, releases: slow, modpacks: slow, modpack: slow, upgrades: slow, targets: slow, fates: slow,
    playerpack: ({path, body}) => daemon.ask(path, body, 180), //with a modpack, it is downloaded again
    create: async asked => {
      const {pack, ...answer} = await daemon.ask<{id: string, pack?: string}>('create', {...asked.body, user: asked.account.username}, 90)
      const what = pack ? 'modpack ' + pack : `${asked.text('software')} ${asked.has('version') ? asked.text('version') : ''}`.trim()
      names.set(answer.id, asked.text('name').trim())
      await log(asked, 'servidor', asked.has('brought') ? 'Importou o servidor' : 'Criou o servidor', what + (asked.is('eula') ? ', e aceitou a EULA' : ''), answer.id)
      return answer
    },
    export: act('servidor', asked => ['Exportou o servidor', asked.is('variables') ? 'com as variáveis' : '']),
    duplicate: async asked => {
      const from = await nameOf(asked.text('server')), answer = await pass(asked)
      names.set(answer.id, asked.text('name').trim())
      await log(asked, 'servidor', 'Criou o servidor', `cópia de ${from}${asked.has('backup') ? ', do backup ' + asked.text('backup') : ''}`, answer.id)
      return answer
    },
    /** The page asks for the name to be typed, and it is checked here too. */
    delete: async asked => {
      const server = asked.text('server')
      if (asked.text('name').trim() !== await nameOf(server)) throw new Refusal(400, 'O nome não é o do servidor.')
      const answer = await daemon.ask<Record<string, never>>('delete', asked.body, 120)
      await log(asked, 'servidor', 'Apagou o servidor')
      names.delete(server)
      return answer
    },
    /** Written down before it goes: what it does isn't known here, not even if it turns the server off. */
    command: async asked => {
      await log(asked, 'comando', 'Comando', asked.text('text').trim().slice(0, 1000))
      return pass(asked)
    },
    power: async asked => {
      const action = asked.text('action')
      if (!Object.hasOwn(POWER, action)) throw new Refusal(400, 'Ação desconhecida.')
      const answer = await pass(asked)
      if (asked.has('after') && Object.hasOwn(LATER, action)) await log(asked, 'servidor', LATER[action]!, `em ${asked.text('after')} segundos`)
      else await log(asked, 'servidor', POWER[action]!)
      return answer
    },
    eula: async asked => {
      await daemon.ask('eula', {...asked.body, user: asked.account.username})
      await log(asked, 'servidor', 'Aceitou a EULA')
      return {}
    },
    upgrade: leaveFor('Mandou atualizar o modpack'),
    switch: leaveFor('Mandou trocar a versão'),
    change: act('servidor', asked => asked.has('name') ? ['Mudou o nome', asked.text('name')] : ['Mudou a configuração', Object.entries(SETTINGS).filter(([key]) => asked.has(key as keyof typeof SETTINGS)).map(([, name]) => name).join(', ')]),
    reinstall: act('servidor', () => ['Mandou reinstalar']),
    setoptions: act('servidor', asked => ['Mudou as opções do Minecraft', asked.list('values').map(key => Object.hasOwn(OPTIONS, key) ? OPTIONS[key] : key).join(', ')]),
    settextures: act('servidor', asked => [asked.text('link').trim() ? 'Mudou o pacote de texturas' : 'Tirou o pacote de texturas']),
    seticon: act('servidor', asked => [asked.text('icon') ? 'Mudou o ícone' : 'Tirou o ícone']),
    setagenda: act('servidor', asked => [asked.has('id') ? 'Mudou a agenda' : 'Agendou', asked.text('name')]),
    dropagenda: act('servidor', asked => ['Tirou da agenda', asked.text('name')]),
    runagenda: act('servidor', asked => ['Rodou agora', asked.text('name')]),
    save: act('arquivo', asked => [asked.has('version') ? 'Editou' : 'Criou', asked.text('path')]),
    folder: act('arquivo', asked => ['Criou a pasta', asked.text('path')]),
    move: act('arquivo', asked => [asked.is('rename') ? 'Mudou o nome de' : 'Moveu', `${several(asked.list('paths'))} para ${asked.text('to') || 'a pasta do servidor'}`]),
    copy: act('arquivo', asked => ['Copiou', asked.text('path')]),
    erase: act('arquivo', asked => ['Apagou', several(asked.list('paths'))]),
    zip: act('arquivo', asked => ['Compactou', several(asked.list('paths'))]),
    unzip: act('arquivo', asked => ['Extraiu', asked.text('path')]),
    install: act('arquivo', asked => ['Instalou', asked.text('name')]),
    uninstall: act('arquivo', asked => ['Removeu', asked.text('file')]),
    turnaddon: act('arquivo', asked => [asked.is('on') ? 'Ligou o arquivo' : 'Desligou o arquivo', asked.text('file')]),
    player: act('jogador', asked => {
      const action = asked.text('action'), reason = asked.has('reason') ? asked.text('reason').trim() : ''
      return [Object.hasOwn(PLAYERS, action) ? PLAYERS[action]! : 'Mudou', asked.text('name').trim() + (reason && ', ' + reason)]
    }),
    makebackup: act('backup', asked => [asked.has('world') ? 'Mandou fazer um backup só do mundo' : 'Mandou fazer um backup', asked.text('title')]),
    labelbackup: act('backup', asked => ['Mudou o backup', asked.text('name') + (asked.text('title').trim() && ', ' + asked.text('title').trim()) + (asked.is('locked') ? ', protegido de apagar' : '')]),
    dropbackup: act('backup', asked => ['Apagou o backup', asked.text('name')]),
    restore: act('backup', asked => ['Mandou restaurar o backup', asked.text('name')]),

    // ---- the repositories

    github: pass, projects: pass, planproject: pass, dismissproject: pass,
    repositories: slow, preview: slow, absentproject: slow, lookproject: slow,
    /** GitHub comes back to the address the panel was opened by, which only the browser knows. */
    connectgithub: async ({path, body, origin}) => {
      if (!origin) throw new Refusal(400, 'Conecte o GitHub pelo navegador.')
      return daemon.ask(path, {...body, origin})
    },
    connectedgithub: access('Conectou o GitHub', ({owner}) => 'como ' + owner),
    dropgithub: access('Desconectou o GitHub'),
    createproject: asked => project(asked, ({id}) => id),
    moreproject: asked => project(asked, () => asked.text('project')),
    updateproject: async asked => {
      const answer = await pass(asked)
      await write(asked, 'servidor', 'Mandou atualizar do GitHub', `${answer.name} para a ${answer.version}`)
      return answer
    },
    dropproject: async asked => {
      const answer = await pass(asked)
      await write(asked, 'servidor', 'Deixou de seguir no GitHub', answer.name)
      return answer
    },

    // ---- the notices

    notices: pass, testdiscord: slow,
    connectdiscord: access('Conectou o Discord'),
    dropdiscord: access('Desconectou o Discord'),
    setnotices: access('Mudou o que é avisado no Discord')
  }

  return {routes, log, nameOf}
}

const several = (paths: string[]) => paths.length <= 3 ? paths.join(', ') : `${paths.slice(0, 3).join(', ')} e mais ${paths.length - 3}`
