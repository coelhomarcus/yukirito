// The picture of a skin, which comes from Mojang by its code.

export const SIDE = 64

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d', {willReadFrequently: true})!
  canvas.width = width
  canvas.height = height
  pen.imageSmoothingEnabled = false
  return {canvas, pen}
}

/** The old pictures have half the height: the left arm and leg are the right ones in a mirror. */
function modern(image: HTMLImageElement) {
  const {canvas, pen} = canvasOf(SIDE, SIDE)
  pen.drawImage(image, 0, 0)
  if (image.height !== SIDE / 2) return canvas
  //and a hat without anything transparent is the background of the picture, which the game doesn't show either
  const hat = pen.getImageData(32, 0, 32, 16).data
  if (hat.every((value, i) => i % 4 !== 3 || value === 255)) pen.clearRect(32, 0, 32, 16)
  pen.scale(-1, 1)
  //the four sides, the top and the bottom of each one
  for (const [from, to] of [[0, 16], [40, 32]] as const) for (const [x, y, height, next] of [[4, 16, 4, 4], [8, 16, 4, 8], [0, 20, 12, 8], [4, 20, 12, 4], [8, 20, 12, 0], [12, 20, 12, 12]] as const) {
    pen.drawImage(image, from + x, y, 4, height, -(to + next) - 4, y + 32, 4, height)
  }
  return canvas
}

const known = new Map<string, Promise<HTMLCanvasElement>>()
/** A skin in 64 by 64. One that failed is asked for again next time. */
export function load(code: string) {
  let skin = known.get(code)
  if (!skin) {
    skin = new Promise<HTMLCanvasElement>((done, failed) => {
      const image = new Image()
      image.onload = () => done(modern(image))
      image.onerror = () => failed(Error('A Mojang não mandou a skin.'))
      image.crossOrigin = 'anonymous'
      image.src = 'https://textures.minecraft.net/texture/' + code
    })
    skin.catch(() => known.delete(code))
    known.set(code, skin)
  }
  return skin
}

/** The face, with the hat on top, in a canvas of 8 by 8. */
export function drawFace(canvas: HTMLCanvasElement, skin: HTMLCanvasElement) {
  const pen = canvas.getContext('2d')!
  pen.imageSmoothingEnabled = false
  pen.clearRect(0, 0, 8, 8)
  for (const from of [8, 40]) pen.drawImage(skin, from, 8, 8, 8, 0, 0, 8, 8)
}
