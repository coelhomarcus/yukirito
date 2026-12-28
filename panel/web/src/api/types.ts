// O que o painel responde, igual ao que `Web.java` e o daemon escrevem.

/** LOST é da página: o daemon parou de responder, e ninguém sabe do servidor. */
export type ServerState = 'OFF' | 'STARTING' | 'ON' | 'STOPPING' | 'LOST'

export interface Server {
  /** Nunca muda. O nome é só o que se lê. */
  id: string
  name: string
  software: string
  /** O nome do programa. */
  program: string
  /** Junta servidores, e não é um: não tem mundo, jogadores nem whitelist. */
  proxy?: boolean
  /** Vazia num jar próprio. */
  version: string
  install: 'INSTALLING' | 'FAILED' | 'READY'
  /** Onde está a instalação, em bytes. Falta enquanto procura o que baixar. `total` é 0 se quem oferece não diz, e com `setup` já é o instalador que roda. */
  progress?: {done: number, total: number, setup: boolean}
  /** Por que não instalou. */
  error?: string
  state: ServerState
  /** Alguém ligou, e ele deve continuar no ar. */
  wanted: boolean
  /** Há quanto tempo está neste estado. */
  seconds: number
  /** Algo mudou e só vale depois de reiniciar. */
  outdated?: boolean
  /** O que se faz com os arquivos dele, e que não deixa ligar. */
  busy?: string
  /** Por que não ligou, ou desistiu de ligar. */
  problem?: string
  /** Quantas vezes caiu em 24 horas, e quando foi a última. */
  crashes?: number
  crashed?: number
  /** Em MB, como `limit` e `disk`. */
  memory: number
  processor?: number
  disk?: number
  /** O que se reserva da máquina para ele, com a folga. */
  limit: number
  port: number
  /** Só se chega nele de dentro da máquina. */
  internal?: boolean
}

export interface Machine {
  cores: number
  processor?: number
  memory?: number
  free?: number
  disk?: number
  diskFree?: number
  /** Quanto ainda dá para reservar. */
  room?: number
}

export interface State {
  servers: Server[]
  memory: number
  machine: Machine
  /** A versão da página que o painel tem. */
  panel: string
}

export interface Usage { hour: {at: number, memory: number, processor: number}[] }

export interface Program {
  id: string
  name: string
  about: string
  proxy?: boolean
}
export interface Catalog {
  software: Program[]
  javas: number[]
  /** Como "25565 a 25600". */
  ports: string
}
export interface Versions { versions: string[], recommended?: string }

export interface NewServer {
  name: string
  software: string
  version: string
  memory: number
  java?: number
  port?: number
  internal?: boolean
  eula: boolean
  start: boolean
}

export interface ConsolePage {
  start: string
  next: number
  lines: string[]
}

export interface Details {
  /** O que o programa pode usar, em MB, e o mínimo. */
  memory: number
  least: number
  /** O escolhido, ou 0 para o que a versão pede, que é `needs`. */
  java: number
  needs: number
  build: string
  port: number
  internal: boolean
  flags: string
  environment: Record<string, string>
  created: number
  eulaAt?: number
  eulaBy?: string
  command: string
  /** Quanto dá para reservar para ele, com o que já é dele. */
  room?: number
  ports: string
  javas: number[]
}
export type Change = Partial<Pick<Details, 'memory' | 'java' | 'port' | 'internal' | 'flags' | 'environment'>> & {name?: string}

export interface Entry {
  name: string
  folder?: boolean
  link?: boolean
  size: number
  modified: number
}
export interface OpenedFile {
  size: number
  modified: number
  text?: string
  /** Muda a cada texto diferente. Vai junto ao salvar, para ninguém passar por cima de outra mudança. */
  version?: string
  folder?: boolean
  /** Por que não vem o texto. */
  why?: 'link' | 'large' | 'binary'
}

/** As opções do server.properties que o painel mostra. Só vêm as que a versão dele tem. */
export type GameOptions = Record<string, string>

export interface ServerIcon { icon?: string, wrong?: boolean }

export type PlayerAction = 'op' | 'deop' | 'allow' | 'disallow' | 'kick' | 'ban' | 'pardon'
export interface Ban { name: string, reason: string, by: string, at: number }
export interface Players {
  /** Faltam com ele desligado, ou se ele não respondeu. */
  online?: string[]
  count?: number
  most?: number
  operators: string[]
  allowed: string[]
  banned: Ban[]
  /** Quem já entrou, do mais recente ao mais antigo. */
  seen: string[]
  whitelist: boolean
}

export interface Project {
  project: string
  title: string
  slug: string
  icon?: string
}
/** Um .jar da pasta. O que não é do Modrinth só tem o arquivo. */
export interface Addon extends Partial<Project> {
  file: string
  size: number
  version?: string
  update?: {id: string, version: string}
}
/** @see silent o Modrinth não respondeu, e só se sabe dos arquivos */
export interface Addons { installed: Addon[], silent?: boolean }
export interface Found extends Project { about: string, author: string, downloads: number }
export interface Release {
  id: string
  version: string
  type: 'release' | 'beta' | 'alpha'
  at: number
  size: number
  /** O que vem junto, porque ele não funciona sem. */
  needs: string[]
}

export interface Backup {
  name: string
  at: number
  size: number
  title: string
  locked: boolean
}
export interface Backups {
  backups: Backup[]
  /** Quantos ficam, sem contar os protegidos. */
  kept: number
  /** Enquanto se faz um: quanto já foi lido, em MB. */
  making?: number
  /** Por que o último não deu certo. */
  error?: string
  busy?: string
}

export type TaskAction = 'COMMAND' | 'START' | 'STOP' | 'RESTART' | 'BACKUP'
export interface Task {
  action: TaskAction
  /** O comando, ou o nome do backup. */
  text: string
  /** Quantos segundos depois da de cima. */
  pause: number
}
export interface CronFields { minute: string, hour: string, day: string, month: string, week: string }
export interface ScheduleDraft extends CronFields {
  name: string
  active: boolean
  once: boolean
  online: boolean
  tasks: Task[]
}
export interface Schedule extends ScheduleDraft {
  id: number
  next?: number
  last?: number
  error?: string
  running?: boolean
}
export interface Agenda { schedules: Schedule[] }

export interface LogEntry {
  id: number
  kind: string
  at: number
  user: string
  action: string
  detail: string
  server: string
  /** Como o servidor se chamava. */
  name: string
  ip: string
}
export interface LogPage { entries: LogEntry[], more: boolean }

export interface Session { stage: 'in' | 'setup' | 'login', user?: string }

type None = Record<string, never>
/** Um pedido sobre um servidor. */
type Of<T = object> = {server: string} & T

/** Cada endereço de /api: o que se manda e o que volta. */
export interface Calls {
  session: [None, Session]
  setup: [{code: string, user: string, password: string}, {secret: string, qr: string}]
  confirm: [{totp: string}, {user: string}]
  login: [{user: string, password: string, totp: string}, {user: string}]
  logout: [None, None]
  password: [{current: string, next: string}, None]
  state: [None, State]
  log: [{before: number, search: string, kind: string, server: string}, LogPage]
  usage: [{server?: string}, Usage]
  software: [None, Catalog]
  versions: [{software: string}, Versions]
  create: [NewServer, {id: string}]
  delete: [Of<{name: string}>, None]
  power: [Of<{action: 'start' | 'stop' | 'restart' | 'kill'}>, None]
  command: [Of<{text: string}>, None]
  console: [Of<{start?: string, after?: number}>, ConsolePage]
  details: [Of, Details]
  change: [Of<Change>, Details]
  reinstall: [Of, None]
  files: [Of<{path: string}>, {files: Entry[]}]
  file: [Of<{path: string}>, OpenedFile]
  save: [Of<{path: string, text: string, version?: string}>, OpenedFile]
  folder: [Of<{path: string}>, None]
  move: [Of<{paths: string[], to: string, rename?: boolean}>, None]
  copy: [Of<{path: string}>, {path: string}]
  erase: [Of<{paths: string[]}>, None]
  zip: [Of<{paths: string[]}>, {path: string}]
  unzip: [Of<{path: string}>, None]
  options: [Of, {values: GameOptions}]
  setoptions: [Of<{values: GameOptions}>, {values: GameOptions}]
  /** O server-icon.png em base64. `wrong` é o que está na pasta e o jogo não aceita. */
  icon: [Of, ServerIcon]
  /** Vazio tira o que havia. */
  seticon: [Of<{icon: string}>, ServerIcon]
  players: [Of, Players]
  player: [Of<{action: PlayerAction, name: string, reason?: string}>, Players]
  addons: [Of, Addons]
  search: [Of<{text: string, from: number}>, {found: Found[], total: number}]
  releases: [Of<{project: string}>, {releases: Release[], choice?: string}]
  install: [Of<{release: string, name: string}>, {names: string[]}]
  uninstall: [Of<{file: string}>, None]
  backups: [Of, Backups]
  makebackup: [Of<{title: string, locked: boolean}>, None]
  labelbackup: [Of<{name: string, title: string, locked: boolean}>, None]
  dropbackup: [Of<{name: string}>, None]
  restore: [Of<{name: string}>, None]
  agenda: [Of, Agenda]
  setagenda: [Of<ScheduleDraft & {id?: number}>, Agenda & {saved: number}]
  dropagenda: [Of<{id: number, name: string}>, Agenda]
  runagenda: [Of<{id: number, name: string}>, Agenda]
}
