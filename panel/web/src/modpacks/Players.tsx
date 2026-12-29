// What the players install to join a server with mods: a single file, that their launcher opens.
import {Download} from 'lucide-react'
import {useEffect, useState} from 'react'
import {Only} from '../addons/Catalogue'
import {api, playersLink} from '../api/client'
import type {PlayerPack, Server} from '../api/types'
import {useBusy} from '../servers/actions'
import {kindOf} from '../state'
import {Button, Loading, Modal} from '../ui'
import {DIVIDED} from '../ui/looks'
import {bytes} from '../words'

const WHY: Record<PlayerPack['mods'][number]['why'], string> = {
  required: 'Quem joga precisa dele.', needed: 'Outro mod do pacote precisa dele.', own: 'Não é do Modrinth: o arquivo vai dentro do pacote.', unknown: 'O autor não diz se quem joga precisa.',
  optional: 'Opcional para quem joga.', unsupported: 'Só funciona no servidor.'
}
const goingOf = (pack: PlayerPack) => pack.mods.filter(one => one.goes).map(one => one.file)

export function ForPlayers({server, close}: {server: Server, close: () => void}) {
  const {id} = server, [pack, setPack] = useState<PlayerPack>(), [failed, setFailed] = useState(''), [chosen, choose] = useState<string[]>([]), [busy, work] = useBusy()
  useEffect(() => {
    const control = new AbortController()
    api('playerpack', {server: id}, control.signal).then(made => { setPack(made); choose(goingOf(made)) }, (e: Error) => control.signal.aborted || setFailed(e.message))
    return () => control.abort()
  }, [id])
  async function download() {
    let ready = pack!
    const same = goingOf(ready).length === chosen.length && goingOf(ready).every(file => chosen.includes(file))
    if (!same && !await work(async () => setPack(ready = await api('playerpack', {server: id, files: chosen})))) return
    location.assign(playersLink(id, ready.id)) //it is downloaded, and the page stays
  }
  const first = pack && [...pack.mods].sort((a, b) => Number(b.why !== 'optional' && b.why !== 'unsupported') - Number(a.why !== 'optional' && a.why !== 'unsupported'))
  return <Modal title="Pacote para quem joga" about={`Um arquivo .mrpack com o ${kindOf(server)} e os mods nas mesmas versões do servidor.`} close={close}
    foot={<><Button onClick={close}>Fechar</Button><Button look="main" icon={Download} disabled={!pack || busy} onClick={download}>{busy ? 'Montando' : 'Baixar o pacote'}</Button></>}>
    {!pack ? failed ? <p className="text-red">{failed}</p> : <><Loading/><p className="-mt-4 pb-4 text-center text-faint">Vendo de quais mods quem joga precisa</p></> : <>
      <p>Mande para os seus amigos. Cada um abre o arquivo no launcher, como o Modrinth App ou o Prism Launcher, e ele baixa o resto sozinho.</p>
      {pack.base && <p className="mt-3">Tem tudo do modpack <span className="text-ink">{pack.base.title} {pack.base.version}</span>{pack.base.removed.length > 0 && <>, menos o que não está mais ligado aqui: <span className="wrap-anywhere text-ink">{pack.base.removed.join(', ')}</span></>}.</p>}
      {first!.length > 0 && <><h3 className="mt-6 mb-1 text-ink">{pack.base ? 'Mods que você pôs além do modpack' : 'Mods do servidor'}</h3>
        <p className="mb-2 text-md text-faint">{chosen.length} de {first!.length} vão no pacote. Desmarque os que não devem ir.</p>
        <ul>{first!.map(({file, title, why}) => <li key={file} className={DIVIDED + ' px-2.5 py-1.5'}><Only on={chosen.includes(file)} change={on => choose(on ? [...chosen, file] : chosen.filter(one => one !== file))}>
          <span className="min-w-0 flex-1 wrap-anywhere"><span className="block text-ink">{title || file}</span><small className="block text-md font-normal text-faint">{WHY[why] ?? WHY.unknown}</small></span></Only></li>)}</ul></>}
      {!pack.base && !first!.length && <p className="mt-4">Ainda não há mods ligados: o pacote leva só o {kindOf(server)}.</p>}
      <p className="mt-4 text-md text-faint">O arquivo tem {bytes(pack.size)}. Quando você mudar os mods, baixe e mande de novo.</p></>}</Modal>
}
