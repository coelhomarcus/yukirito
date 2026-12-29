import {expect, test} from 'bun:test'
import {browserOf} from './browsers'

test('a browser is told in words, whatever it says of the others', () => {
  const chrome = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
  expect(browserOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) ' + chrome)).toBe('Chrome no Windows')
  expect(browserOf(`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${chrome} Edg/130.0`)).toBe('Edge no Windows')
  expect(browserOf('Mozilla/5.0 (Linux; Android 15) ' + chrome.replace('Safari', 'Mobile Safari'))).toBe('Chrome no Android')
  expect(browserOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:130.0) Gecko/20100101 Firefox/130.0')).toBe('Firefox no Mac')
  expect(['', 'curl/8', '<b>Chrome</b>', undefined].map(one => browserOf(one))).toEqual(Array(4).fill('Outro programa'))
})
