import {expect, test} from 'vitest'
import {fits, reserved, toGigabytes, toMegabytes} from './memory'

test('a folga é de um quarto, e nunca menos que o mínimo', () => expect([reserved(1024), reserved(1024, 8), reserved(4096)]).toEqual([1536, 1280, 5120]))
test('o maior que cabe, com a folga dele', () => expect([fits(5120), fits(5119), fits(1000), fits(0)]).toEqual([4096, 3584, 0, 0]))
test('gigabytes com vírgula ou ponto', () => {
  expect(['2', '2,5', ' 0.5 ', '', 'dois', '0', '-1'].map(toMegabytes)).toEqual([2048, 2560, 512, undefined, undefined, undefined, undefined])
  expect([512, 2048, 2560].map(toGigabytes)).toEqual(['0,5', '2', '2,5'])
})
