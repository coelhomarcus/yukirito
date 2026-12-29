// The addresses of the page, which React Router reads in shell/Shell.tsx and servers/ServerPage.tsx.

export const HOME = '/', ADMIN = '/admin', ACCOUNT = '/conta', MODPACKS = '/modpacks', GITHUB = '/github', FOLLOWED = ADMIN + '/github'

/** The name of a file can have # and %, which mean something else in an address. */
const written = (path: string) => path.split('/').map(encodeURIComponent).join('/')
/** @param inside the tab and what is open in it, like "arquivos/plugins" */
export const serverPath = (id: string, inside = '') => `/servidor/${id}${inside && '/' + written(inside)}`

/** Where the servers of a repository are created. @param given as owner/name, or its address on GitHub. Undefined if it is neither */
export function repositoryPath(given: string) {
  const [, name] = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?([\w-]+\/[\w.-]+)(?:[/?#].*)?$/.exec(given.trim()) || []
  return name && GITHUB + '/' + name.replace(/\.git$/, '')
}

/** A file open in the editor of a server, or a folder with its things in sight. */
export const fileAt = (id: string, path: string) => serverPath(id, 'arquivos' + (path && '/' + path))

/** Where the tabs that no longer exist are now, for who kept the address. */
export const GONE: Record<string, string> = {minecraft: 'configuracoes/jogo', rede: 'configuracoes/endereco', inicio: 'configuracoes/memoria', ajustes: 'configuracoes', atividade: 'configuracoes/atividade'}

/** Where an address of before leads to: they were all written after a #. */
export function moved(hash: string) {
  const [, page, rest = ''] = /^#\/?(servidor|admin|conta)(\/.*)?$/.exec(hash) || []
  return page && (page === 'servidor' && rest.length < 2 ? HOME : '/' + page + rest)
}
