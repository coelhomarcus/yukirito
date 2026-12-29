import {expect, test} from 'bun:test'
import {GONE} from '../address'
import {findParts, partsOf, tabsOf} from './tabs'

const paper = {software: 'paper', proxy: false}, proxy = {software: 'velocity', proxy: true}, names = (server: Parameters<typeof tabsOf>[0]) => tabsOf(server).map(tab => tab.name)
const found = (search: string) => findParts(partsOf(paper), search).map(({part, line}) => [part.name, line])

test('each program only has the tabs that make sense for it', () => {
  expect(names(paper)).toEqual(['Console', 'Jogadores', 'Plugins', 'Arquivos', 'Backups', 'Agenda', 'Configurações'])
  expect(names({software: 'fabric'})).toContain('Mods')
  expect(names({software: 'vanilla'})).not.toContain('Plugins')
  expect(names(proxy)).not.toContain('Jogadores')
  expect(partsOf(proxy).map(part => part.name)).toEqual(['Geral', 'Memória RAM', 'Programa', 'Endereço', 'Atividade'])
})
test('the search says which setting was found', () => {
  expect(found('')).toHaveLength(8)
  expect(found('porta')).toEqual([['Endereço', 'Porta, Portas extras']])
  expect(found('DISTANCIA')).toEqual([['Jogo', 'Distância em chunks']])
  expect(found('motd')).toEqual([['Mensagem e ícone', 'Mensagem (MOTD)']])
  expect(found('dns')).toEqual([['Endereço', 'Portas e quem conecta']])
  expect(found('nada disso')).toEqual([])
})
test('the tabs that no longer exist lead to a part that does', () => {
  const paths = partsOf(paper).map(({path}) => ['configuracoes', path].filter(Boolean).join('/'))
  for (const now of Object.values(GONE)) expect(paths).toContain(now)
})
