import {Archive, Globe, Power, RotateCw, Square, TerminalSquare, type LucideIcon} from 'lucide-react'
import type {Task, TaskAction} from '../api/types'

/** What can happen by itself. */
export const ACTIONS: Record<TaskAction, {name: string, icon: LucideIcon, about: string}> = {
  COMMAND: {name: 'Mandar um comando', icon: TerminalSquare, about: 'O mesmo que digitar no console.'},
  BACKUP: {name: 'Fazer backup', icon: Archive, about: 'Com o nome que você der. Os mais velhos saem sozinhos, menos os protegidos.'},
  WORLD: {name: 'Fazer backup só do mundo', icon: Globe, about: 'Menor que um de tudo: sem os plugins, os mods e as configurações.'},
  RESTART: {name: 'Reiniciar', icon: RotateCw, about: 'Quem estiver jogando sai.'},
  STOP: {name: 'Desligar', icon: Square, about: 'Continua desligado até alguém ligar, ou até outra tarefa.'},
  START: {name: 'Ligar', icon: Power, about: 'Não faz nada se ele já estiver ligado.'}
}

/** What it does, in a phrase. */
export const deeds = (tasks: Task[]) => tasks.map(({action, text}) => action === 'COMMAND' ? `Mandar o comando “${text}”` : ACTIONS[action].name).join(', depois ')
