import {expect, test} from 'bun:test'
import {place} from './icon'

test('the picture is in the middle of the icon', () => {
  expect(place(1920, 1080, 'fill')).toEqual({x: -25, y: 0, width: 114, height: 64})
  expect(place(1920, 1080, 'whole')).toEqual({x: 0, y: 14, width: 64, height: 36})
  expect(place(16, 16, 'fill')).toEqual({x: 0, y: 0, width: 64, height: 64})
  expect(place(5000, 1, 'whole')).toEqual({x: 0, y: 32, width: 64, height: 1})
})
