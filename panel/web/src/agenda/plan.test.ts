import {expect, test} from 'bun:test'
import {cronText, day, EVERY, fromCron, said, toCron} from './plan'

const now = new Date(2026, 11, 26, 21, 0) //a Saturday
const cron = (text: string) => { const [minute = '', hour = '', day = '', month = '', week = ''] = text.split(' '); return {minute, hour, day, month, week} }
const week = (days: number, hour = '05:00') => ({often: 'week' as const, days, hour, date: '2026-12-26'})

test('the days of the week become cron and come back', () => {
  for (const [days, text] of [[EVERY, '0 5 * * *'], [31, '0 5 * * 1,2,3,4,5'], [96, '0 5 * * 0,6'], [1, '0 5 * * 1']] as const) {
    expect(cronText(toCron(week(days))!)).toBe(text)
    expect(fromCron(cron(text), false, now)).toEqual(week(days))
  }
  expect([toCron(week(0)), toCron(week(1, '')), toCron({...week(0), often: 'once', date: ''})]).toEqual([undefined, undefined, undefined])
})
test('a single day, this year or the next', () => {
  const once = (date: string) => ({often: 'once' as const, days: EVERY, hour: '20:30', date})
  expect(cronText(toCron(once('2026-12-31'))!)).toBe('30 20 31 12 *')
  expect(fromCron(cron('30 20 31 12 *'), true, now)).toEqual(once('2026-12-31'))
  expect(fromCron(cron('30 20 2 1 *'), true, now)).toEqual(once('2027-01-02'))
})
test('says when it happens', () => {
  expect(['0 5 * * *', '0 5 * * 1,2,3,4,5', '30 20 * * 0,6', '0 18 * * 1,6', '*/10 * * * *', '0 */2 * * *', '0 5 1 * *'].map(text => said(cron(text), false)))
    .toEqual(['Todo dia às 05:00', 'De segunda a sexta às 05:00', 'Sábado e domingo às 20:30', 'Toda seg e sáb às 18:00', 'A cada 10 minutos', 'A cada 2 horas', 'No dia 1 de cada mês às 05:00'])
  expect(['*/10 8-22 * * 1-5', '15 * * * *', '0 8-22 * * *', '0 6,18 * * *', '*/15 * * * 0,6', '* * * * *'].map(text => said(cron(text), false)))
    .toEqual(['A cada 10 minutos, das 08:00 às 22:59, de segunda a sexta', 'De hora em hora, aos 15 minutos', 'De hora em hora, das 08:00 às 22:00', 'Todo dia às 06:00 e 18:00', 'A cada 15 minutos, sábado e domingo', 'Todo minuto'])
  expect(['0 5 1 1 *', '1-5 * * * *', '*/10 8,9 * * *', '0 5 * * 5-1', '0 5 1 * 1'].map(text => said(cron(text), false))).toEqual(['0 5 1 1 *', '1-5 * * * *', '*/10 8,9 * * *', '0 5 * * 5-1', '0 5 1 * 1'])
  expect(said(cron('5 9 3 4 *'), true)).toBe('Em 03/04 às 09:05, uma vez')
  expect([day(now.getTime(), now), day(now.getTime() + 86_400_000, now), day(now.getTime() + 3 * 86_400_000, now)]).toEqual(['Hoje', 'Amanhã', 'Terça, 29 de dezembro'])
})
