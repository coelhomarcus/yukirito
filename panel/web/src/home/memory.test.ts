import {expect, test} from 'bun:test'
import {fits, reserved, toGigabytes, toMegabytes} from './memory'

test('the slack is a quarter, and never less than the minimum', () => expect([reserved(1024), reserved(1024, 8), reserved(4096)]).toEqual([1536, 1280, 5120]))
test('the biggest that fits, with its slack', () => expect([fits(5120), fits(5119), fits(1000), fits(0)]).toEqual([4096, 3584, 0, 0]))
test('gigabytes with a comma or a dot', () => {
  expect(['2', '2,5', ' 0.5 ', '', 'dois', '0', '-1'].map(toMegabytes)).toEqual([2048, 2560, 512, undefined, undefined, undefined, undefined])
  expect([512, 2048, 2560].map(toGigabytes)).toEqual(['0,5', '2', '2,5'])
})
