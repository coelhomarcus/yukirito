import {expect, test} from 'bun:test'
import {existsSync, readFileSync} from 'node:fs'
import {iconOf, ICONS} from './icons'

test('each name has the picture of what it is', () => {
  const file = (name: string) => iconOf({name}), folder = (name: string, open?: boolean) => iconOf({name, folder: true}, open)
  expect(['server.jar', 'config.yml', 'server.properties', '2026-01-01.log.gz', 'latest.log', 'level.dat_old', 'leia'].map(file)).toEqual(['jar', 'yaml', 'settings', 'zip', 'log', 'minecraft', 'file'])
  expect([folder('world'), folder('world_nether', true), folder('plugins'), folder('server.jar'), folder('coisas', true)]).toEqual(['folder-global', 'folder-global-open', 'folder-plugin', 'folder', 'folder-open'])
})
test('every picture exists, and goes to the page', () => {
  const [, listed = ''] = /\{([\w,-]+)\}\.svg/.exec(readFileSync(import.meta.dir + '/FileIcon.tsx', 'utf8')) || []
  expect(listed.split(',').toSorted()).toEqual([...new Set(ICONS)].toSorted())
  expect(ICONS.filter(icon => !existsSync(`${import.meta.dir}/../../../node_modules/material-icon-theme/icons/${icon}.svg`))).toEqual([])
})
