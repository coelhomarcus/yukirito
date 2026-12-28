import {expect, test} from 'bun:test'
import {build, STRIDE} from './model'

const {numbers, parts} = build(false)
/** Each vertex of a part, only of the layer below. */
const vertices = (name: string, model = {numbers, parts}) => {
  const {first, count} = model.parts.find(part => part.name === name)!
  return Array.from({length: count / 2}, (_, i) => [...model.numbers.slice((first + i) * STRIDE, (first + i + 1) * STRIDE)])
}
const extent = (all: number[][], i: number) => [Math.min(...all.map(one => one[i]!)), Math.max(...all.map(one => one[i]!))]

test('the body has the measures of the game', () => {
  expect(parts.map(part => part.count)).toEqual(Array(6).fill(72))
  expect([extent(vertices('head'), 1), extent(vertices('rightLeg'), 1)]).toEqual([[24, 32], [0, 12]])
  expect([extent(vertices('rightArm'), 0), extent(vertices('leftArm'), 0)]).toEqual([[-8, -4], [4, 8]])
  expect(extent(vertices('rightArm', build(true)), 0)).toEqual([-7, -4])
})

test('the face looks ahead, not mirrored', () => {
  const front = vertices('head').filter(one => one[5] === 1), at = (x: number, y: number) => front.find(one => one[0] === x && one[1] === y)!.slice(6).map(one => one * 64)
  expect([at(-4, 32), at(4, 24)]).toEqual([[8, 8], [16, 16]])
})

test('no side takes dots from outside the picture', () => {
  for (const slim of [false, true]) for (let i = 0, all = build(slim).numbers; i < all.length; i += STRIDE) for (const spot of [all[i + 6]!, all[i + 7]!]) expect(spot >= 0 && spot <= 1).toBe(true)
})
