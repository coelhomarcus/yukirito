import {expect, test} from 'bun:test'
import {inlines, markdown, safe} from './markdown'

test('reads what the descriptions use', () => {
  expect(markdown('# Oi\n\nUm **texto** com `código` e [link](https://a.com/b_(c)).\n- um\n- dois\n  - três\n\n---')).toEqual([
    {kind: 'heading', level: 1, of: ['Oi']},
    {kind: 'text', of: ['Um ', {kind: 'strong', of: ['texto']}, ' com ', {kind: 'code', of: ['código']}, ' e ', {kind: 'link', to: 'https://a.com/b_(c)', of: ['link']}, '.']},
    {kind: 'list', items: [[{kind: 'text', of: ['um']}], [{kind: 'text', of: ['dois']}, {kind: 'list', items: [[{kind: 'text', of: ['três']}]]}]]},
    {kind: 'line'}
  ])
  expect(markdown('| A | B |\n|---|:-:|\n| 1 | 2 |')).toEqual([{kind: 'table', head: [['A'], ['B']], rows: [[['1'], ['2']]]}])
  expect(markdown('```yml\na: <b>1</b>\n```')).toEqual([{kind: 'code', text: 'a: <b>1</b>'}])
  expect(markdown('[Wiki][w]\n\n[w]: https://a.com')).toEqual([{kind: 'text', of: [{kind: 'link', to: 'https://a.com', of: ['Wiki']}]}])
  expect(inlines('snake_case_name e 2 * 3 * 4')).toEqual(['snake_case_name e 2 * 3 * 4'])
})

test('turns HTML into the same, and never keeps a tag', () => {
  expect(markdown('<p align="center">\n  <a href="https://a.com">\n <img src="https://cdn.modrinth.com/a.png" alt="Logo" width="300">\n</a><br/>\n<i>oi</i></p>')).toEqual([
    {kind: 'text', of: [{kind: 'link', to: 'https://a.com', of: [{kind: 'image', from: 'https://cdn.modrinth.com/a.png', alt: 'Logo'}]}, {kind: 'break'}, {kind: 'em', of: ['oi']}]}])
  expect(markdown('<h2>Um &amp; dois</h2><script>alert(1)</script>')).toEqual([{kind: 'heading', level: 2, of: ['Um & dois']}])
  expect(markdown('/msg <player> oi')).toEqual([{kind: 'text', of: ['/msg <player> oi']}])
})

test('a link only leads to a site', () => {
  for (const to of ['javascript:alert(1)', 'data:text/html,x', '//a.com', 'vbscript:x', '']) expect(safe(to)).toBeUndefined()
  expect(safe('/mod/abc')).toBe('https://modrinth.com/mod/abc')
})

test('a strange text doesn\'t hang the page', () => {
  const start = performance.now()
  for (const piece of ['![a](b', '[', '**a', '`', '> ', '- ', '<a href="', '<b>', '_a', '|-', '\\', '(']) markdown(piece.repeat(8000))
  expect(performance.now() - start).toBeLessThan(4000)
})
