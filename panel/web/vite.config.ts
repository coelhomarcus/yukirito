import react from '@vitejs/plugin-react'
import {readFile} from 'node:fs/promises'
import {defineConfig, type Plugin} from 'vite'

/** O painel em Java, para trabalhar na página sem compilar tudo: PANEL=http://127.0.0.1:8080 npm run dev */
const proxy = {'^/(api/|download)': {target: process.env.PANEL || 'http://127.0.0.1:8080', changeOrigin: false}} //o painel recusa pedidos de outro endereço
/** A mesma de Web.java: `npm run preview` mostra se algo da página pronta é barrado por ela. */
const policy = (styles: string) => `default-src 'none'; script-src 'self'; style-src ${styles}; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`

/** O editor de arquivos escreve os próprios estilos, e prova com uma palavra que veio com a página. */
const page: Plugin = {
  name: 'page',
  configurePreviewServer: ({middlewares}) => {
    middlewares.use(async (request, response, next) => {
      if (request.url?.split('?')[0] !== '/') return next()
      response.setHeader('Content-Type', 'text/html; charset=utf-8').setHeader('Content-Security-Policy', policy("'self' 'nonce-preview'"))
      response.end((await readFile('dist/index.html', 'utf8')).replace('{{nonce}}', 'preview'))
    })
  }
}

export default defineConfig({
  plugins: [react(), page],
  build: {
    target: 'es2023',
    assetsInlineLimit: 0, //a política de segurança não aceita letra escrita dentro do estilo
    modulePreload: {polyfill: false},
    manifest: 'manifest.json',
    chunkSizeWarningLimit: 700
  },
  server: {proxy},
  preview: {proxy, headers: {'Content-Security-Policy': policy("'self'")}}
})
