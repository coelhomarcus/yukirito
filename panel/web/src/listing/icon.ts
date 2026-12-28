// Turns any picture that the browser opens into the icon that the game accepts: a PNG of 64 by 64.
export const SIDE = 64
/** Full, with the edges cut, or whole, with the rest transparent. */
export type Fit = 'fill' | 'whole'
const LARGEST = 30 << 20

/** Where the picture goes inside the icon. */
export function place(width: number, height: number, fit: Fit) {
  const scale = (fit === 'fill' ? Math.max : Math.min)(SIDE / width, SIDE / height), wide = Math.max(1, Math.round(width * scale)), tall = Math.max(1, Math.round(height * scale))
  return {x: Math.round((SIDE - wide) / 2), y: Math.round((SIDE - tall) / 2), width: wide, height: tall}
}

export async function open(file: File) {
  if (file.size > LARGEST) throw new Error('A imagem passa de 30 MB.')
  const image = new Image()
  try {
    image.src = await new Promise<string>((good, bad) => {
      const reader = new FileReader()
      reader.onload = () => good(reader.result as string)
      reader.onerror = () => bad(reader.error)
      reader.readAsDataURL(file)
    })
    await image.decode()
  } catch {
    throw new Error('Este arquivo não abriu como imagem. Envie um PNG, JPG, WebP, GIF ou SVG.')
  }
  return image
}

/** Its size. An SVG may have none, and does well in any. */
export const sizeOf = (image: HTMLImageElement) => ({width: image.naturalWidth || 512, height: image.naturalHeight || 512})

const canvas = (width: number, height: number) => {
  const own = document.createElement('canvas')
  own.width = width
  own.height = height
  return [own, own.getContext('2d')!] as const
}

/** The finished icon, in base64. */
export function convert(image: HTMLImageElement, fit: Fit) {
  let {width, height} = sizeOf(image), from: CanvasImageSource = image
  const {x, y, ...to} = place(width, height, fit)
  //by half each time: all at once, a big picture loses its details
  while (width > to.width * 2 && height > to.height * 2) {
    const [half, brush] = canvas(width = Math.ceil(width / 2), height = Math.ceil(height / 2))
    brush.imageSmoothingQuality = 'high'
    brush.drawImage(from, 0, 0, width, height)
    from = half
  }
  const [icon, brush] = canvas(SIDE, SIDE)
  brush.imageSmoothingEnabled = to.width < width //a small one grows dot by dot, without blurring
  brush.imageSmoothingQuality = 'high'
  brush.drawImage(from, x, y, to.width, to.height)
  return icon.toDataURL('image/png').split(',')[1]!
}
