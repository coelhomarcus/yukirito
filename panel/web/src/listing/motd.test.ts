import {expect, test} from 'bun:test'
import {paint, shades} from './motd'

test('the colors of the message', () => {
  expect(shades('Oi §averde §lforte§r normal\n§6ouro')).toEqual([[{text: 'Oi ', look: ''}, {text: 'verde ', look: 'ca'}, {text: 'forte', look: 'ca sl'}, {text: ' normal', look: ''}], [{text: 'ouro', look: 'c6'}]])
  expect(shades('§l§aA cor apaga o estilo')).toEqual([[{text: 'A cor apaga o estilo', look: 'ca'}]])
  expect(shades('§a§kum\ndois')).toEqual([[{text: 'um', look: 'ca sk'}], [{text: 'dois', look: 'ca sk'}]])
  expect(shades('')).toEqual([[]])
})

test("painting a part doesn't change what comes after", () => {
  expect(paint('Oi galera', 3, 3, 'a')).toEqual({motd: 'Oi §agalera', from: 5, to: 5})
  expect(paint('Oi galera boa', 3, 9, 'a')).toEqual({motd: 'Oi §agalera§r boa', from: 5, to: 11})
  expect(paint('§6§lOi galera boa', 7, 13, 'c')).toEqual({motd: '§6§lOi §cgalera§6§l boa', from: 9, to: 15})
  expect(paint('Oi galera', 3, 9, 'l')).toEqual({motd: 'Oi §lgalera', from: 5, to: 11})
  expect(paint('§aum§bdois', 0, 10, 'c')).toEqual({motd: '§cumdois', from: 2, to: 8})
})
