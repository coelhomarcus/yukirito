// The days and times of the schedules: from cron to words, and from the simple fields to cron.
import type {CronFields} from '../api/types'

export const DAYS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']
/** Monday is 1, Tuesday 2, Wednesday 4... added up. */
export const EVERY = 127
const WEEK = 31
const two = (value: number) => String(value).padStart(2, '0')

function repeats(days: number) {
  if (days === EVERY) return 'Todo dia'
  if (days === WEEK) return 'De segunda a sexta'
  if (days === EVERY - WEEK) return 'Sábado e domingo'
  return 'Toda ' + new Intl.ListFormat('pt-BR').format(DAYS.filter((_, i) => days >> i & 1))
}
/** The day as the browser's field writes it. */
export const dayOf = (at: number) => { const date = new Date(at); return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}` }

/** What can be chosen without knowing cron: some days of the week, or a single day, and a time. */
export interface Simple { often: 'week' | 'once', days: number, date: string, hour: string }

/** Nothing if something is still missing. */
export function toCron({often, days, date, hour}: Simple): CronFields | undefined {
  const time = /^(\d\d):(\d\d)/.exec(hour), day = /^\d{4}-(\d\d)-(\d\d)$/.exec(date)
  if (!time || often === 'once' && !day || often === 'week' && !days) return
  const at = {minute: String(+time[2]!), hour: String(+time[1]!)}
  if (often === 'once') return {...at, day: String(+day![2]!), month: String(+day![1]!), week: '*'}
  return {...at, day: '*', month: '*', week: days === EVERY ? '*' : DAYS.flatMap((_, i) => days >> i & 1 ? [(i + 1) % 7] : []).sort().join(',')}
}

/** The other way around. Nothing if it is a time that the simple fields can't say. */
export function fromCron({minute, hour, day, month, week}: CronFields, once: boolean, now = new Date()): Simple | undefined {
  if (!/^\d+$/.test(minute) || !/^\d+$/.test(hour)) return
  const time = `${two(+hour)}:${two(+minute)}`, blank = {days: EVERY, date: dayOf(now.getTime())}
  if (day === '*' && month === '*' && /^(\*|[0-7](,[0-7])*)$/.test(week) && !once) return {...blank, often: 'week', hour: time, days: week === '*' ? EVERY : week.split(',').reduce((sum, one) => sum | 1 << (+one + 6) % 7, 0)}
  if (!once || !/^\d+$/.test(day) || !/^\d+$/.test(month) || week !== '*') return
  const date = new Date(now.getFullYear(), +month - 1, +day, +hour, +minute)
  if (date <= now) date.setFullYear(date.getFullYear() + 1)
  return {...blank, often: 'once', hour: time, date: dayOf(date.getTime())}
}

export const cronText = ({minute, hour, day, month, week}: CronFields) => [minute, hour, day, month, week].join(' ')
/** When it happens, in words, or the cron itself if there are no short words for it. */
export function said(cron: CronFields, once: boolean) {
  const simple = fromCron(cron, once), every = /^\*\/(\d+)$/.exec(cron.minute)
  if (simple) return simple.often === 'week' ? `${repeats(simple.days)} às ${simple.hour}` : `Em ${two(+cron.day)}/${two(+cron.month)} às ${simple.hour}, uma vez`
  if (every && cronText(cron) === `*/${every[1]} * * * *`) return `A cada ${every[1]} minutos`
  return cronText(cron)
}
export function day(at: number, now = new Date()) {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), away = Math.round((new Date(new Date(at).toDateString()).getTime() - from) / 86_400_000)
  return away === 0 ? 'Hoje' : away === 1 ? 'Amanhã' : new Intl.DateTimeFormat('pt-BR', {weekday: 'long', day: 'numeric', month: 'long'}).format(at).replace('-feira', '').replace(/^./, one => one.toUpperCase())
}
