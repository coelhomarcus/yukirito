// Numbers, times and sizes in words.
export const plural = (count: number, one: string, many: string) => `${count.toLocaleString('pt-BR')} ${count === 1 ? one : many}`
export const size = (mb: number) => mb < 1000 ? `${mb} MB` : `${(mb / 1024).toLocaleString('pt-BR', {maximumFractionDigits: 1})} GB`
export const bytes = (count: number) => count < 1024 ? `${count} bytes` : count < 1048576 ? `${Math.round(count / 1024)} KB` : size(Math.round(count / 1048576))
export const moment = (at: number) => new Intl.DateTimeFormat('pt-BR', {dateStyle: 'short', timeStyle: 'short'}).format(at)
export const clock = (at: number) => new Intl.DateTimeFormat('pt-BR', {timeStyle: 'short'}).format(at)
export const ago = (at: number) => 'há ' + duration((Date.now() - at) / 1000)

export function duration(seconds: number) {
  if (seconds < 60) return 'menos de 1 minuto'
  if (seconds < 3600) return plural(Math.floor(seconds / 60), 'minuto', 'minutos')
  if (seconds < 172800) return plural(Math.floor(seconds / 3600), 'hora', 'horas')
  const days = Math.floor(seconds / 86400)
  return days < 60 ? plural(days, 'dia', 'dias') : days < 730 ? plural(Math.floor(days / 30.44), 'mês', 'meses') : plural(Math.floor(days / 365.25), 'ano', 'anos')
}

/** "4:05", for what is about to happen. */
export const left = (seconds: number) => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')

export const decimal = (value: number) => value.toLocaleString('pt-BR', {maximumFractionDigits: 1})
export const percent = (part: number, whole: number) => whole ? Math.round(part / whole * 100) + '%' : '0%'
/** "118 mi", for when the exact number doesn't matter. */
export const compact = (value: number) => new Intl.NumberFormat('pt-BR', {notation: 'compact', maximumFractionDigits: 1}).format(value)
