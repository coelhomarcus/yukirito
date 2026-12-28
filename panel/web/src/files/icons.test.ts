import {Coffee, Database, Earth, FileArchive, FileCog, FileText, Folder, Link2, Puzzle, ScrollText} from 'lucide-react'
import {expect, test} from 'bun:test'
import {iconFor} from './icons'

test('each name has the icon of what it is', () => {
  const file = (name: string) => iconFor({name, folder: false}), folder = (name: string) => iconFor({name, folder: true})
  expect([file('server.jar'), file('config.yml'), file('server.properties'), file('2026-01-01.log.gz'), file('latest.log'), file('level.dat_old'), file('leia')]).toEqual([Coffee, FileCog, FileCog, FileArchive, ScrollText, Database, FileText])
  expect([folder('world'), folder('world_nether'), folder('plugins'), folder('server.jar'), folder('cache')]).toEqual([Earth, Earth, Puzzle, Folder, Folder])
  expect(iconFor({name: 'plugins', folder: true, link: true})).toBe(Link2)
})
