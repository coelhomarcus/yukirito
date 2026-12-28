// A memória de um servidor, em gigabytes para quem escolhe e em megabytes para o daemon.

/** A mesma conta de `Server.reserve`, no daemon: o Java usa mais do que o programa pode pedir. */
export const reserved = (mb: number, java = 17) => mb + Math.max(Math.floor(mb / 4), java >= 17 ? 512 : 256)
/** O maior que ainda cabe, de meio em meio giga. */
export function fits(room: number, java = 17) {
  let mb = 0
  while (reserved(mb + 512, java) <= room) mb += 512
  return mb
}
/** "2,5" e "2.5" valem o mesmo. Nada se não é um número. */
export function toMegabytes(text: string) {
  const value = Number(text.trim().replace(',', '.'))
  return text.trim() && value > 0 ? Math.round(value * 1024) : undefined
}
export const toGigabytes = (mb: number) => (mb / 1024).toLocaleString('pt-BR', {maximumFractionDigits: 2, useGrouping: false})
