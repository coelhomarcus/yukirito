import {expect, test} from 'bun:test'
import {clean, marked, painted, parse} from './lines'

test('splits the time, the severity and whose the line is', () => {
  expect(parse('[12:30:01 INFO]: Done (3.2s)! For help, type "help"')).toEqual({time: '12:30:01', text: 'Done (3.2s)! For help, type "help"', kind: 'info', from: undefined})
  expect(parse('[12:30:01 INFO]: [Essentials] Banco conectado')).toMatchObject({from: 'Essentials', text: 'Banco conectado'})
  expect(parse('[12:30:01 WARN] [com.velocitypowered.Proxy]: devagar')).toMatchObject({from: 'Proxy', text: 'devagar', kind: 'warn'})
  expect(parse('[12:30:01 ERROR]: quebrou')).toMatchObject({kind: 'error'})
  expect(parse('WARNING: A terminally deprecated method')).toEqual({text: 'WARNING: A terminally deprecated method', kind: 'warn'})
  expect(parse('\tat java.lang.Thread.run(Thread.java:1)')).toEqual({text: '\tat java.lang.Thread.run(Thread.java:1)'})
})

test('understands the lines of Vanilla, Fabric and Forge, and those of the daemon', () => {
  expect(parse('[12:30:01] [Server thread/INFO]: Done (3.2s)!')).toEqual({time: '12:30:01', text: 'Done (3.2s)!', kind: 'info', from: undefined})
  expect(parse('[26Dec2026 12:30:01.123] [main/WARN] [net.minecraftforge.fml.loading.moddiscovery/SCAN]: devagar')).toEqual({time: '12:30:01', text: 'devagar', kind: 'warn', from: 'moddiscovery'})
  expect(parse('[yukirito] Baixando o Paper 1.21.11.')).toEqual({text: 'Baixando o Paper 1.21.11.', from: 'YUKIRITO', ours: true, kind: 'info'})
})

test('paints with the colors of the game and of the terminal', () => {
  expect(painted('§aligou §lagora§r fim')).toEqual([['ligou ', 'ca'], ['agora', 'ca bold'], [' fim', undefined]])
  expect(painted('\x1b[31;1merro\x1b[0m ok')).toEqual([['erro', 'c4 bold'], [' ok', undefined]])
  expect(painted('§e10 vidas')).toEqual([['10 vidas', 'ce']])
})

test('highlights numbers, quotes and addresses', () => {
  expect(painted('levou 32ms')).toEqual([['levou ', undefined], ['32ms', 'number']])
  expect(painted('[server connection] Ana -> "lobby"')).toEqual([['[server connection] ', 'dim'], ['Ana -> ', undefined], ['"lobby"', 'quote']])
  expect(painted('de /127.0.0.1:5000')).toEqual([['de ', undefined], ['/127.0.0.1:5000', 'dim']])
})

test('nothing of the text is lost when painting', () => {
  for (const text of ["Can't keep up! Did the system time change, or is the server overloaded? Running 2041ms behind", '{"a": 1, \'b\': "c"} 9f1c2d3e-0000-4000-8000-1234567890ab fim', '§', ''])
    expect(painted(text).map(([piece]) => piece).join('')).toBe(clean(text))
})

test('marks what is searched for', () => {
  expect(marked('Lobby e lobby', 'LOBBY')).toEqual([['Lobby', 'mark'], [' e '], ['lobby', 'mark']])
  expect(marked('a.c', '.')).toEqual([['a'], ['.', 'mark'], ['c']])
  expect(marked('igual', '')).toEqual([['igual']])
})
