// What the panel answers, the same that the daemon writes. The panel itself (src/routes.ts) uses these types too.

/** LOST is of the page: the daemon stopped answering, and nobody knows about the server. */
export type ServerState = 'OFF' | 'STARTING' | 'ON' | 'STOPPING' | 'LOST'

export interface Server {
  /** Never changes. The name is only what people read. */
  id: string
  name: string
  software: string
  /** The name of the program. */
  program: string
  /** It joins servers, and isn't one: it has no world, players or whitelist. */
  proxy?: boolean
  /** The ids of the servers here that this proxy leads to, as its own file says. */
  behind?: string[]
  /** Empty in a jar of one's own. */
  version: string
  /** The modpack it has. With `needed`, who plays has to have the same one. */
  pack?: {title: string, version: string, slug: string, needed?: boolean, /** Sent by a person, and not of the catalogue. */ own?: boolean}
  /** The repository it came from, and the version of it that it has. */
  origin?: {project: string, name: string, version: string}
  install: 'INSTALLING' | 'FAILED' | 'READY'
  /** It is being made from another one, and has nothing to download. */
  copying?: boolean
  /** Its files are coming from the .zip of a server from another place. */
  bringing?: boolean
  /** The only build that is installed of its version, the one that it had in that other place. */
  pinned?: string
  /** Where the installation is, or the update of the modpack, in bytes. Missing while it looks for what to download. `total` is 0 if the source doesn't say, and with `setup` it is already the installer that runs. */
  progress?: {done: number, total: number, setup: boolean}
  /** Why it wasn't installed. */
  error?: string
  state: ServerState
  /** Someone turned it on, and it should stay up. */
  wanted: boolean
  /** How long it has been in this state. */
  seconds: number
  /** Something changed and only counts after a restart. */
  outdated?: boolean
  /** What is being done with its files, and doesn't let it start. */
  busy?: string
  /** How many mods that others ask for aren't in its folder, as of the last time someone looked. */
  missing?: number
  /** Why it didn't start, or gave up starting. */
  problem?: string
  /** What a button can do about it, with what it changes to. Without `memory`, no more RAM fits. */
  fix?: {kind: 'JAVA', java: number} | {kind: 'MEMORY', memory?: number} | {kind: 'PORT', port: number} | {kind: 'EULA' | 'PROGRAM' | 'FLAGS'}
  /** How many times it crashed in 24 hours, and when the last one was. */
  crashes?: number
  crashed?: number
  /** Why it was, when it is known. */
  crashedBy?: string
  /** How many are playing and how many fit, as of some seconds ago. Missing in a proxy, with it off, or if it doesn't answer. */
  players?: number
  most?: number
  /** Ticks of the game in a second, 20 when nothing is late, and how long each one takes, in milliseconds. Missing if it isn't known. */
  tps?: number
  tick?: number
  /** Its version says how late the game is, once it is on. */
  ticks?: boolean
  /** It was told in the chat that it will stop or restart, in so many seconds. */
  leaving?: {action: 'stop' | 'restart', seconds: number}
  /** How many of its plugins or mods have a newer version, as of the last time somebody looked. */
  updates?: number
  /** In MB, like `limit` and `disk`. */
  memory: number
  processor?: number
  disk?: number
  /** What is reserved of the machine for it, with the slack. */
  limit: number
  port: number
  /** Other ports of its own, open in TCP and UDP, for what its plugins or mods open. */
  extra?: Extra[]
  /** It is only reached from inside the machine. */
  internal?: boolean
}

export interface Extra { port: number, /** What it is for, as somebody wrote. */ use: string }

export interface Machine {
  cores: number
  processor?: number
  memory?: number
  free?: number
  disk?: number
  diskFree?: number
  /** How much can still be reserved. */
  room?: number
}

export interface State {
  servers: Server[]
  memory: number
  machine: Machine
  /** The repositories with servers here. `next` is the newer version, and `doing` what is happening now. `error` is why the last update stopped. */
  projects?: {id: string, name: string, next?: string, doing?: string, error?: string}[]
  /** Where the players find the machine: its IP, or what was chosen in ADDRESS. Missing while it isn't known. */
  address?: string
  /** The version of the page that the panel has. */
  panel: string
}

export type NoticeKind = 'CRASH' | 'BACKUP' | 'DISK' | 'VERSION'
/** What is told to a channel of Discord. `name` is what the webhook is called there, and `error` why the last one didn't arrive. */
export interface Notices { connected: boolean, name?: string, kinds?: NoticeKind[], error?: string }

/** One for each minute of the last hour, or for each ten of the last seven days. Without `players` or `tps` while nobody knows how many there were. `tps` is the worst of that time. */
export interface Usage { points: {at: number, memory: number, processor: number, players?: number, tps?: number}[] }

export interface Program {
  id: string
  name: string
  about: string
  proxy?: boolean
}
export interface Catalog {
  software: Program[]
  javas: number[]
  /** Like "25565 a 25600". */
  ports: string
}
export interface Versions { versions: string[], recommended?: string }

export interface NewServer {
  name: string
  software?: string
  version?: string
  /** A release of a modpack, which says the program and the version by itself. */
  pack?: string
  /** Or the id of one that was sent. */
  own?: string
  /** Or a server from another place, with what was chosen of what came in it: the daemon refuses if any is missing. */
  brought?: {id: string, /** The same build, instead of the newest. */ same: boolean, online: boolean, operators: string[], flags: boolean, voice: boolean, /** Only for one that was exported from here, and that has them. */ schedules?: boolean, extra?: boolean, variables?: boolean}
  memory: number
  java?: number
  port?: number
  internal?: boolean
  eula: boolean
  start: boolean
  /** Its agenda begins with a backup every day. */
  backup?: boolean
}

export interface ConsolePage {
  start: string
  next: number
  lines: string[]
}

export interface Details {
  /** What the program can use, in MB, and the least. */
  memory: number
  least: number
  /** The chosen one, or 0 for the one the version needs, which is `needs`. */
  java: number
  needs: number
  build: string
  port: number
  extra: Extra[]
  internal: boolean
  flags: string
  /** If it starts again when it turns itself off, as after a match. */
  again: boolean
  environment: Record<string, string>
  created: number
  eulaAt?: number
  eulaBy?: string
  command: string
  /** How much can be reserved for it, with what is already its own. */
  room?: number
  ports: string
  javas: number[]
}
export type Change = Partial<Pick<Details, 'memory' | 'java' | 'port' | 'extra' | 'internal' | 'flags' | 'again' | 'environment'>> & {name?: string}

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
  /** Changes with each different text. It goes along when saving, so that nobody overwrites another change. */
  version?: string
  folder?: boolean
  /** Why the text doesn't come. */
  why?: 'link' | 'large' | 'binary'
}

/** The options of server.properties that the panel shows. Only those that its version has come. */
export type GameOptions = Record<string, string>

/** The resource pack. `needed` and `prompt` are missing in the versions where the player always chooses, and `sum` is how the game knows it is the right one. */
export interface Textures { link: string, sum: string, needed?: boolean, prompt?: string }

export interface ServerIcon { icon?: string, wrong?: boolean }

/** @see kind OWN has `code`, STANDARD uses one of the game's, NOBODY is no account with the name, SILENT is Mojang without an answer */
export interface SkinOf { kind: 'OWN' | 'STANDARD' | 'NOBODY' | 'SILENT', code?: string, slim?: boolean }

export type PlayerAction = 'op' | 'deop' | 'allow' | 'disallow' | 'kick' | 'ban' | 'pardon'
export interface Ban { name: string, reason: string, by: string, at: number }
export interface Players {
  /** Missing with it off, or if it didn't answer. */
  online?: string[]
  count?: number
  most?: number
  operators: string[]
  allowed: string[]
  banned: Ban[]
  /** Who has already joined, from the most recent to the oldest. */
  seen: string[]
  whitelist: boolean
}

export interface Project {
  project: string
  title: string
  slug: string
  icon?: string
}
/** A .jar of the folder. One that isn't from Modrinth only has the file. */
export interface Addon extends Partial<Project> {
  file: string
  size: number
  version?: string
  update?: {id: string, version: string}
  /** It is in the folder, but the program doesn't read it. */
  off?: boolean
  /** Where what it lets change is: a file, or a folder with a / at the end. Missing before it starts for the first time. */
  settings?: string
}
/** @see silent Modrinth didn't answer, and only the files are known */
/** What becomes of a plugin or mod in another version, by what its author says on Modrinth. Without a `title` nobody knows it, and its fate is `unknown`. */
export interface Fated extends Partial<Pick<Project, 'title' | 'slug' | 'icon' | 'project'>> { file: string, version?: string, fate: 'fits' | 'update' | 'none' | 'unknown', next?: {version: string, type: Release['type']} }
/** @property by the names of the files that ask for it @property off the file that brings it, but is off */
export interface Missing { id: string, by: string[], off?: string }
/** What changed in the versions between two, newest first. `more` is how many older ones were left out. */
export interface Changes { changes: {version: string, type: Release['type'], at: number, text: string}[], more?: number }
export interface Addons { installed: Addon[], silent?: boolean, missing?: Missing[] }
export type SearchOrder = 'relevance' | 'downloads' | 'follows' | 'updated' | 'newest'
export interface Asked { text: string, from: number, count: number, order: SearchOrder, with: string[], without: string[], hidden: string[], alone: boolean, open: boolean }
export interface Found extends Project {
  about: string
  author: string
  downloads: number
  followers: number
  updated: number
  categories: string[]
  /** The newest one it is made for. Only in a search. */
  minecraft?: string
  /** If who plays has to have it too. */
  client: 'required' | 'optional' | 'unsupported' | 'unknown' | ''
}
/** All about a project. The body is Markdown. */
export interface Sheet extends Found {
  type: 'plugin' | 'mod' | 'modpack' | string
  body: string
  published: number
  license?: string
  links: Partial<Record<'source' | 'issues' | 'wiki' | 'discord', string>>
  /** Of Minecraft, from the oldest to the newest. */
  versions: string[]
  gallery: {url: string, title: string}[]
}
export interface Release {
  id: string
  version: string
  type: 'release' | 'beta' | 'alpha'
  at: number
  size: number
  /** What comes along, because it doesn't work without it. */
  needs: string[]
}

export interface PackRelease extends Release {
  /** The id of a program, and the version of Minecraft. */
  software: string
  minecraft: string
}

/** A server from another place, which was sent. What it says only suggests: nothing of it counts without being chosen. */
export interface SentServer {
  id: string
  /** Of its folder, or empty. */
  name: string
  /** In bytes: what comes, and what stays out. */
  size: number
  left: number
  /** Empty when nobody can tell. `like` is what it really was, when the program here only takes its place. */
  software: string
  version: string
  build: string
  like: string
  /** The version that last saved the world. */
  world?: string
  mods: number
  modsOff: number
  plugins: number
  pluginsOff: number
  players: number
  /** In MB, or 0. */
  memory: number
  flags: string
  online: boolean
  whitelist: boolean
  allowed: number
  remote: boolean
  operators: string[]
  port?: number
  /** The port of its voice chat. */
  voice?: number
  /** It left a panel like this one, and brought what isn't in its folder. */
  exported?: boolean
  proxy?: boolean
  internal?: boolean
  schedules?: ScheduleDraft[]
  extra?: Extra[]
  /** Only their names. */
  variables?: string[]
}
/** Everything of a server in a .zip, for another place. `making` is how much was already read, in MB, and `until` when the one that is ready goes away. */
export interface Exported { making?: number, busy?: string, error?: string, at?: number, size?: number, until?: number }
/** What the last piece of an upload is answered. */
export interface Uploaded { whole?: boolean, pack?: SentPack, brought?: SentServer }
/** What is in a modpack that was sent. */
export interface SentPack { id: string, title: string, version: string, software: string, minecraft: string, mods: number }
/** What who plays has to install, already made. `why` is what is known of each mod, and `goes` those that are in it. With a modpack, it is the `base`, and only the others are in `mods`. */
export interface PlayerPack {
  id: string
  size: number
  mods: (Partial<Project> & {file: string, why: 'required' | 'optional' | 'unsupported' | 'unknown' | 'own' | 'needed', goes?: boolean})[]
  base?: {title: string, version: string, removed: string[]}
}

export interface Backup {
  name: string
  at: number
  size: number
  title: string
  locked: boolean
  /** It only has the worlds. */
  world?: true
}
export interface Backups {
  backups: Backup[]
  /** How many of each kind are kept, without counting the protected ones. */
  kept: number
  /** While one is being made: how much was already read, in MB. */
  making?: number
  /** What is being made isn't a backup, but another server like it, or its .zip for another place. */
  copying?: boolean
  exporting?: boolean
  /** Why the last one failed. */
  error?: string
  busy?: string
}

export type TaskAction = 'COMMAND' | 'START' | 'STOP' | 'RESTART' | 'BACKUP' | 'WORLD'
export interface Task {
  action: TaskAction
  /** The command, or the name of the backup. */
  text: string
  /** How many seconds after the one above. */
  pause: number
  /** For how many seconds stopping or restarting is told in the chat before, 0 for not at all. */
  warn: number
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
  /** What the server was called. */
  name: string
  ip: string
}
export interface LogPage { entries: LogEntry[], more: boolean }

/** Where somebody is in with the account. `own` is the one that asks. */
export interface OpenSession { id: number, since: number, seen: number, ip: string, /** Like "Chrome no Windows". Empty for an old one, until it is used again. */ browser: string, own: boolean }

export interface Session { stage: 'in' | 'setup' | 'login', user?: string }

type None = Record<string, never>
/** A request about a server. */
type Of<T = object> = {server: string} & T

/** A version of a repository: a release, or a commit of a branch. */
export interface Edition { id: string, label: string, notes: string, at: number, /** Its author says that it isn't finished. */ early?: boolean }
/** One of the servers of a repository, before being made. */
export interface Offered {
  /** What the repository calls it. */
  key: string
  name: string
  software: string
  program: string
  proxy?: boolean
  /** Empty when the jar comes from the repository. */
  version: string
  memory: number
  internal: boolean
  /** A free one, and in `wanted` the one it asked for, if it can't have it. */
  port: number
  wanted?: number
}
/** Something the repository doesn't have, and asks for. */
export interface Question { name: string, question: string }
export interface Preview {
  repository: string
  description: string
  private: boolean
  /** Its main branch, and the one being followed: empty for the releases. */
  main: string
  branch: string
  /** Newest first, and in `version` the id of the one being looked at. */
  versions: Edition[]
  version?: string
  name?: string
  servers?: Offered[]
  asked?: Question[]
  /** Why this version can't be used. */
  problem?: string
}
/** What a new version changes in a server: the files that change, those changed here too, and those that go away. */
export interface Changed { server: string, put: string[], both: string[], gone: string[], /** The version its program goes to. */ program?: string, /** The variables or the way it starts change. */ start?: boolean }
/** A repository with servers here. */
export interface Followed {
  id: string
  name: string
  repository: string
  branch: string
  now?: Edition
  next?: Edition
  /** When GitHub was last asked, and why it didn't answer. */
  looked: number
  silent?: string
  /** Why the last update didn't end. */
  error?: string
  doing?: string
  /** What `version` would change, already downloaded. With something in `asked`, by its name, that comes first. */
  plan?: {version: Edition, asked: Record<string, string>, changes: Changed[], left: string[]}
  servers: {id: string, version: string, label: string}[]
  /** The keys of those that the repository has and nobody made here. */
  missing: string[]
}
type Projects = {projects: Followed[]}
/** The App on GitHub that reads the repositories, whose it is, and where its owner chooses which ones. */
export interface Connection { connected: boolean, owner?: string, choose?: string, page?: string }
/** What was chosen of each server, by its key, and the answers of what was asked. */
interface Chosen { variables: Record<string, string>, eula: boolean, start: boolean, backup: boolean, servers: Record<string, {name: string, memory: number, port: number}> }

/** With `data`, it is about the datapacks, and not the plugins or mods. */
interface Packs { data?: true }

/** Each address of /api: what is sent and what comes back. */
export interface Calls {
  session: [None, Session]
  setup: [{code: string, user: string, password: string}, {secret: string, qr: string}]
  confirm: [{totp: string}, {user: string}]
  login: [{user: string, password: string, totp: string}, {user: string}]
  logout: [None, None]
  password: [{current: string, next: string}, None]
  sessions: [None, {sessions: OpenSession[]}]
  /** Without `id`, all but this one. */
  endsession: [{id?: number}, None]
  /** The secret of another authenticator app, which only counts after its first code goes in `confirmapp`. */
  newapp: [{current: string}, {secret: string, qr: string}]
  confirmapp: [{totp: string}, None]
  state: [None, State]
  log: [{before: number, search: string, kind: string, server: string}, LogPage]
  usage: [{server?: string, week?: true}, Usage]
  software: [None, Catalog]
  github: [None, Connection]
  /** What the browser takes to GitHub, for the App to be made there. */
  connectgithub: [{organization: string}, {url: string, manifest: string}]
  connectedgithub: [{code: string, state: string}, Connection]
  dropgithub: [None, Connection]
  notices: [None, Notices]
  setnotices: [{kinds: NoticeKind[]}, Notices]
  /** The address of a webhook, which never comes back. */
  connectdiscord: [{webhook: string}, Notices]
  testdiscord: [None, Notices]
  dropdiscord: [None, Notices]
  repositories: [None, {repositories: {name: string, description: string, private: boolean}[]}]
  /** Without `branch`, the releases if there are any. An empty `version` is the newest. */
  preview: [{repository: string, version: string, branch?: string}, Preview]
  createproject: [{repository: string, branch: string, version: string} & Chosen, {id: string, name: string, version: string}]
  projects: [None, Projects]
  lookproject: [{project: string}, Projects]
  absentproject: [{project: string}, {version: string, servers: Offered[], asked: Question[]}]
  moreproject: [{project: string} & Chosen, Projects]
  planproject: [{project: string, version: string, variables: Record<string, string>}, Projects]
  dismissproject: [{project: string}, Projects]
  /** `chosen` has, by the id of the server, the files changed on both sides that become those of the repository. */
  updateproject: [{project: string, version: string, chosen: Record<string, string[]>}, {name: string, version: string}]
  dropproject: [{project: string}, {name: string}]
  versions: [{software: string}, Versions]
  create: [NewServer, {id: string}]
  /** How much of an upload already came, and what was answered if it came whole. Whoever was still sending it is cut. */
  uploaded: [{id: string}, {size: number, done?: Uploaded}]
  dropupload: [{id: string}, None]
  /** Another one like it, off. Without `backup`, as it is now. */
  duplicate: [Of<{name: string, backup?: string}>, {id: string}]
  /** The .zip with everything of it. With `variables`, those of the environment go too. */
  exported: [Of, Exported]
  export: [Of<{variables: boolean}>, Exported]
  dropexport: [Of, Exported]
  delete: [Of<{name: string}>, None]
  /** With `after`, stopping and restarting are told in the chat and only happen after so many seconds, until `cancel`. */
  power: [Of<{action: 'start' | 'stop' | 'restart' | 'kill' | 'cancel', after?: number}>, None]
  command: [Of<{text: string}>, None]
  /** Those that its plugins say they have. */
  commands: [Of, {commands: string[]}]
  console: [Of<{start?: string, after?: number}>, ConsolePage]
  details: [Of, Details]
  change: [Of<Change>, Details]
  /** With `start`, it turns on when it is ready. */
  reinstall: [Of<{start?: true}>, None]
  eula: [Of, None]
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
  textures: [Of, Textures]
  /** An empty link takes it away. */
  settextures: [Of<Omit<Textures, 'sum'>>, Textures]
  /** The server-icon.png in base64. `wrong` is one that is in the folder and the game doesn't accept. */
  icon: [Of, ServerIcon]
  /** Empty removes the one there was. */
  seticon: [Of<{icon: string}>, ServerIcon]
  players: [Of, Players]
  skin: [{name: string}, SkinOf]
  player: [Of<{action: PlayerAction, name: string, reason?: string}>, Players]
  addons: [Of<Packs>, Addons]
  search: [Of<Asked & Packs>, {found: Found[], total: number}]
  project: [{project: string}, Sheet]
  news: [{release: string}, {text: string}]
  /** `program` and `minecraft` are empty for any. */
  modpacks: [Asked & {program: string, minecraft: string}, {found: Found[], total: number}]
  modpack: [{project: string}, {releases: PackRelease[], choice?: string}]
  /** The versions that the modpack of a server can go to. `error` is why the last time didn't work. */
  upgrades: [Of, {releases: PackRelease[], choice?: string, error?: string}]
  /** To a release, or to the id of one that was sent. */
  upgrade: [Of<{release: string} | {own: string}>, None]
  /** Without `files`, those that their pages say. */
  playerpack: [Of<{files?: string[]}>, PlayerPack]
  /** The versions of its program that a server can go to, newest first. With a `world`, only newer ones. The first `early` ones are newer than the recommended one. */
  targets: [Of, Versions & {early?: number, world: boolean, error?: string}]
  fates: [Of<{version: string}>, {addons: Fated[]}]
  /** `off` are the files that stop being read. */
  switch: [Of<{version: string, off: string[]}>, None]
  releases: [Of<{project: string} & Packs>, {releases: Release[], choice?: string}]
  /** One that was off stays off. */
  /** `left` are the names of what a datapack asks for and isn't one. */
  install: [Of<{release: string, name: string} & Packs>, {names: string[], off?: boolean, left?: string}]
  turnaddon: [Of<{file: string, on: boolean} & Packs>, None]
  /** Without `file`, of the modpack. */
  changes: [Of<{file?: string, release: string} & Packs>, Changes]
  uninstall: [Of<{file: string} & Packs>, None]
  backups: [Of, Backups]
  /** With `world`, only of the worlds. */
  makebackup: [Of<{title: string, locked: boolean, world?: true}>, None]
  labelbackup: [Of<{name: string, title: string, locked: boolean}>, None]
  dropbackup: [Of<{name: string}>, None]
  restore: [Of<{name: string}>, None]
  agenda: [Of, Agenda]
  setagenda: [Of<ScheduleDraft & {id?: number}>, Agenda & {saved: number}]
  dropagenda: [Of<{id: number, name: string}>, Agenda]
  runagenda: [Of<{id: number, name: string}>, Agenda]
}
