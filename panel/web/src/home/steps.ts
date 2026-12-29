// The steps to bring a server from another place. What came in it only suggests: here is what the person chose, and what is still missing.
import type {NewServer, SentServer} from '../api/types'
import {reserved, toMegabytes} from './memory'

export const STEPS = ['Enviar', 'O que veio', 'RAM e Java', 'Quem entra', 'Endereço', 'Conferir', 'Pronto']
export const [SEND, WHAT, MEMORY, WHO, WHERE, REVIEW] = [0, 1, 2, 3, 4, 5]
export const OTHER = 'other'
/** The daemon keeps this much for itself, and refuses less than the least. In MB. */
const OWN = 256, LEAST = 512, LEAST_PROXY = 128
/** One that was exported from here also brings its agenda. */
export const stepsOf = ({schedules}: SentServer) => STEPS.map((name, i) => i === WHERE && schedules?.length ? 'Endereço e agenda' : name)

type Answer = '' | 'yes' | 'no'
/** An empty text is what nobody chose yet. */
export interface Chosen {
  name: string
  software: string
  version: string
  same: boolean
  /** In MB, or OTHER for what is in `typed`, in GB. */
  amount: string
  typed: string
  flags: boolean
  accounts: '' | 'official' | 'any'
  operators: string[]
  port: string
  internal: boolean
  voice: Answer
  /** Only of one that was exported from here. */
  schedules: Answer
  extra: Answer
  variables: Answer
  eula: boolean
  start: boolean
  backup: boolean
}

/** Only what isn't delicate is already filled in. @param file the name of the .zip */
export const beginning = ({name, software, version}: SentServer, file = ''): Chosen => ({
  name: (name || file.replace(/\.zip$/i, '')).slice(0, 40).trim(), software, version, same: true,
  amount: '', typed: '', flags: false, accounts: '', operators: [], port: '', internal: false, voice: '', schedules: '', extra: '', variables: '', eula: false, start: false, backup: true
})

export const memoryOf = ({amount, typed}: Chosen) => amount === OTHER ? toMegabytes(typed) : Number(amount) || undefined
/** If it can have the very build that it had there. */
export const hasBuild = ({software, version}: Chosen, sent: SentServer) => !!sent.build && software === sent.software && version === sent.version

/** What has to be chosen before going on. @param whole the RAM of the machine, in MB */
export function missing(step: number, chosen: Chosen, sent: SentServer, whole?: number): string | undefined {
  if (step === WHAT) return !chosen.name.trim() ? 'Dê um nome ao servidor.' : !chosen.software ? 'Escolha o programa.' : !chosen.version && chosen.software !== 'custom' ? 'Escolha a versão.' : undefined
  if (step === MEMORY) {
    if (!chosen.amount) return 'Escolha quanta RAM ele pode usar.'
    const memory = memoryOf(chosen)
    if (!memory) return 'A memória RAM é um número, como 2 ou 2,5.'
    const least = sent.proxy ? LEAST_PROXY : LEAST
    if (memory < least) return `São pelo menos ${least} MB de memória RAM.`
    return whole && reserved(memory) > whole - OWN ? 'A máquina não tem tanta RAM. Escolha menos.' : sent.variables?.length && !chosen.variables ? 'Escolha se as variáveis vêm junto.' : undefined
  }
  if (step === WHO) return chosen.accounts ? undefined : 'Escolha quais contas entram.'
  if (step === WHERE) return !/^\d{0,5}$/.test(chosen.port.trim()) ? 'A porta é um número.' : sent.voice && !chosen.voice ? 'Escolha se o chat de voz ganha uma porta.'
    : sent.extra?.length && !chosen.extra ? 'Escolha se as portas extras são abertas.' : sent.schedules?.length && !chosen.schedules ? 'Escolha se a agenda vem junto.' : undefined
  return step === REVIEW && !chosen.eula && !sent.proxy ? 'Aceite a EULA do Minecraft para criar o servidor.' : undefined
}

/** If the agenda that comes with it already makes backups. */
export const hasBackup = ({schedules}: Chosen, sent: SentServer) => schedules === 'yes' && !!sent.schedules?.some(({active, tasks}) => active && tasks.some(({action}) => action === 'BACKUP'))

/** What is asked of the daemon, which checks everything again. */
export const asked = (chosen: Chosen, sent: SentServer): NewServer => ({
  name: chosen.name.trim(), software: chosen.software, version: chosen.version, memory: memoryOf(chosen)!, internal: chosen.internal, eula: !sent.proxy && chosen.eula, start: chosen.start, backup: chosen.backup && !hasBackup(chosen, sent),
  ...chosen.port.trim() && {port: Number(chosen.port)},
  brought: {id: sent.id, same: chosen.same && hasBuild(chosen, sent), online: chosen.accounts === 'official', operators: chosen.operators, flags: chosen.flags, voice: chosen.voice === 'yes',
    ...sent.schedules?.length && {schedules: chosen.schedules === 'yes'}, ...sent.extra?.length && {extra: chosen.extra === 'yes'}, ...sent.variables?.length && {variables: chosen.variables === 'yes'}}
})

/** A world doesn't open in an older version, so those are left out. @param versions from the newest to the oldest */
export function openable(versions: readonly string[], world?: string) {
  const at = world ? versions.indexOf(world) : -1
  return at < 0 ? versions : versions.slice(0, at + 1)
}

/** An upload that can go on, also after the page is opened again. The file itself has to be chosen again by the person. */
export interface Kept { id: string, name: string, size: number, at: number }
export const isSame = (kept: Kept | undefined, file: {name: string, size: number, lastModified: number}) => !!kept && kept.name === file.name && kept.size === file.size && kept.at === file.lastModified
export function readKept(text: string | null): Kept | undefined {
  try {
    const kept = JSON.parse(text || 'null')
    return kept && /^[a-z0-9]{8,40}$/.test(kept.id) && typeof kept.name === 'string' && typeof kept.size === 'number' && typeof kept.at === 'number' ? kept : undefined
  } catch {
    return
  }
}
