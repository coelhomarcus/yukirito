// The memory of a server, in gigabytes for who chooses and in megabytes for the daemon.

/** The same sum as `Server.reserve`, in the daemon: Java uses more than what the program can ask for. */
export const reserved = (mb: number, java = 17) => mb + Math.max(Math.floor(mb / 4), java >= 17 ? 512 : 256)
/** The biggest that still fits, in steps of half a gigabyte. */
export function fits(room: number, java = 17) {
  let mb = 0
  while (reserved(mb + 512, java) <= room) mb += 512
  return mb
}
/** "2,5" and "2.5" are the same. Nothing if it isn't a number. */
export function toMegabytes(text: string) {
  const value = Number(text.trim().replace(',', '.'))
  return text.trim() && value > 0 ? Math.round(value * 1024) : undefined
}
export const toGigabytes = (mb: number) => (mb / 1024).toLocaleString('pt-BR', {maximumFractionDigits: 2, useGrouping: false})
