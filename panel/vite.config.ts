import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import {readFile} from 'node:fs/promises'
import {defineConfig, type Plugin} from 'vite'
import {nameOf, PAGE, policy} from './src/page.ts'

/** The panel, to work on the page without building everything: PANEL=http://127.0.0.1:8080 bun run dev */
const proxy = {'^/(api/|download)': {target: process.env.PANEL || 'http://127.0.0.1:8080', changeOrigin: false}} //the panel refuses requests from another address

/** The file editor writes its own styles, and proves it with a word that came with the page. */
const page: Plugin = {
  name: 'page',
  //the addresses of the page are all the same document, as in src/web.ts
  configurePreviewServer: ({middlewares}) => {
    middlewares.use(async (request, response, next) => {
      if (nameOf(request.url!.split('?', 1)[0]!) !== PAGE) return next()
      response.setHeader('Content-Type', 'text/html; charset=utf-8').setHeader('Content-Security-Policy', policy("'self' 'nonce-preview'"))
      response.end((await readFile('dist/index.html', 'utf8')).replace('{{nonce}}', 'preview'))
    })
  }
}

export default defineConfig({
  root: 'web',
  plugins: [react(), tailwind(), page],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2023',
    assetsInlineLimit: 0, //the security policy doesn't accept a font written inside the style
    modulePreload: {polyfill: false},
    manifest: 'manifest.json',
    chunkSizeWarningLimit: 700
  },
  server: {proxy},
  preview: {proxy, headers: {'Content-Security-Policy': policy()}}
})
