import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import {readFile} from 'node:fs/promises'
import {defineConfig, type Plugin} from 'vite'

/** The panel in Java, to work on the page without building everything: PANEL=http://127.0.0.1:8080 bun run dev */
const proxy = {'^/(api/|download)': {target: process.env.PANEL || 'http://127.0.0.1:8080', changeOrigin: false}} //the panel refuses requests from another address
/** The same as Web.java's: `bun run preview` shows if something of the finished page is blocked by it. */
const policy = (styles: string) => `default-src 'none'; script-src 'self'; style-src ${styles}; img-src 'self' data: https://cdn.modrinth.com https://textures.minecraft.net; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action https://github.com; frame-ancestors 'none'`

/** The file editor writes its own styles, and proves it with a word that came with the page. */
const page: Plugin = {
  name: 'page',
  //the addresses of the page are all the same document, as in Web.java
  configurePreviewServer: ({middlewares}) => {
    middlewares.use(async (request, response, next) => {
      if (!/^\/($|(servidor|modpacks|github|admin|conta)(\/|$))/.test(request.url?.split('?')[0] || '')) return next()
      response.setHeader('Content-Type', 'text/html; charset=utf-8').setHeader('Content-Security-Policy', policy("'self' 'nonce-preview'"))
      response.end((await readFile('dist/index.html', 'utf8')).replace('{{nonce}}', 'preview'))
    })
  }
}

export default defineConfig({
  plugins: [react(), tailwind(), page],
  build: {
    target: 'es2023',
    assetsInlineLimit: 0, //the security policy doesn't accept a font written inside the style
    modulePreload: {polyfill: false},
    manifest: 'manifest.json',
    chunkSizeWarningLimit: 700
  },
  server: {proxy},
  preview: {proxy, headers: {'Content-Security-Policy': policy("'self'")}}
})
