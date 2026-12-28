// The body of a player in boxes, in the measures of the game: 32 dots tall, with the feet at zero, looking to +z.

export interface Part {
  name: 'head' | 'body' | 'rightArm' | 'leftArm' | 'rightLeg' | 'leftLeg'
  /** The height it turns around. */
  joint: number
  /** Where its vertices start, and how many they are. */
  first: number
  count: number
}

/** The numbers of each vertex: where it is, where its side looks to, and its place in the picture. */
export const STRIDE = 8

type Box = [name: Part['name'], joint: number, middle: [number, number], size: [number, number, number], base: [number, number], over: [number, number], swell: number]

/** The six sides of a box as the game unfolds them in the picture. Each one is its look, its corner on the top left, the way to the right, the way down, and its place. */
function sides([w, h, d]: [number, number, number], [u, v]: [number, number]) {
  return [
    {look: [0, 0, 1], from: [-1, 1, 1], right: [2, 0, 0], down: [0, -2, 0], at: [u + d, v + d, w, h]},
    {look: [0, 0, -1], from: [1, 1, -1], right: [-2, 0, 0], down: [0, -2, 0], at: [u + 2 * d + w, v + d, w, h]},
    {look: [-1, 0, 0], from: [-1, 1, -1], right: [0, 0, 2], down: [0, -2, 0], at: [u, v + d, d, h]},
    {look: [1, 0, 0], from: [1, 1, 1], right: [0, 0, -2], down: [0, -2, 0], at: [u + d + w, v + d, d, h]},
    {look: [0, 1, 0], from: [-1, 1, -1], right: [2, 0, 0], down: [0, 0, 2], at: [u + d, v, w, d]},
    {look: [0, -1, 0], from: [-1, -1, -1], right: [2, 0, 0], down: [0, 0, 2], at: [u + d + w, v, w, d]}
  ] as const
}

/** @param slim with arms of three dots */
export function build(slim: boolean) {
  const arm = slim ? 3 : 4, side = 4 + arm / 2
  const boxes: Box[] = [
    ['head', 24, [0, 28], [8, 8, 8], [0, 0], [32, 0], .5],
    ['body', 24, [0, 18], [8, 12, 4], [16, 16], [16, 32], .25],
    ['rightArm', 22, [-side, 18], [arm, 12, 4], [40, 16], [40, 32], .25],
    ['leftArm', 22, [side, 18], [arm, 12, 4], [32, 48], [48, 48], .25],
    ['rightLeg', 12, [-2, 6], [4, 12, 4], [0, 16], [0, 32], .25],
    ['leftLeg', 12, [2, 6], [4, 12, 4], [16, 48], [0, 48], .25]
  ]
  const numbers: number[] = [], parts: Part[] = []
  for (const [name, joint, [x, y], size, base, over, swell] of boxes) {
    const first = numbers.length / STRIDE, middle = [x, y, 0]
    for (const [spot, more] of [[base, 0], [over, swell]] as const) for (const {look, from, right, down, at: [left, top, wide, tall]} of sides(size, spot)) {
      for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]] as const) {
        for (let i = 0; i < 3; i++) numbers.push(middle[i]! + (from[i]! + right[i]! * a + down[i]! * b) * (size[i]! / 2 + more))
        numbers.push(...look, (left + wide * a) / 64, (top + tall * b) / 64)
      }
    }
    parts.push({name, joint, first, count: numbers.length / STRIDE - first})
  }
  return {numbers: new Float32Array(numbers), parts}
}
