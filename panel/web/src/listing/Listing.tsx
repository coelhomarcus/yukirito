import {Bold, Eraser, Image as ImageIcon, Italic, Shuffle, Strikethrough, Trash2, Underline, Upload, type LucideIcon} from 'lucide-react'
import {useLayoutEffect, useRef, useState, type DragEvent} from 'react'
import {api} from '../api/client'
import type {Server} from '../api/types'
import {put, refresh, useWatch} from '../api/watch'
import {useBusy} from '../servers/actions'
import {isRunning} from '../state'
import {ask, Block, Button, Choices, Modal, tell} from '../ui'
import {convert, open, sizeOf, type Fit} from './icon'
import {COLORS, paint} from './motd'
import {Preview} from './Preview'
import './listing.css'

const STYLES: [code: string, name: string, icon: LucideIcon][] = [['l', 'Negrito', Bold], ['o', 'Itálico', Italic], ['n', 'Sublinhado', Underline], ['m', 'Riscado', Strikethrough], ['k', 'Letras embaralhadas', Shuffle], ['r', 'Sem cor nem estilo daqui em diante', Eraser]]
const LONGEST = 300

/** How the server appears in the game's list: the preview on top, and what changes in it below. */
export function Listing({server, motd, most, change}: {server: Server, motd: string, most: string, change: (motd: string) => void}) {
  const {id} = server, {data} = useWatch('icon', {server: id}, 60_000), {data: players} = useWatch('players', {server: id}, 15_000)
  const [cut, setCut] = useState(false), [picture, setPicture] = useState<HTMLImageElement>(), [busy, work] = useBusy(), [over, setOver] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null), place = useRef<[number, number]>(undefined), later = isRunning(server) ? ' Vale quando o servidor reiniciar.' : ''
  useLayoutEffect(() => {
    if (!place.current) return
    box.current?.focus()
    box.current?.setSelectionRange(...place.current)
    place.current = undefined
  }, [motd])
  function mark(code: string) {
    const {selectionStart, selectionEnd} = box.current!, next = paint(motd, selectionStart, selectionEnd, code)
    if (next.motd.length > LONGEST) return tell(`A mensagem passa de ${LONGEST} letras.`)
    place.current = [next.from, next.to]
    change(next.motd)
  }
  async function bring(chosen?: File) {
    if (!chosen) return
    try {
      setPicture(await open(chosen))
    } catch (e) {
      tell((e as Error).message)
    }
  }
  async function send(icon: string) {
    const good = await work(async () => put(['icon', {server: id}], await api('seticon', {server: id, icon})), (icon ? 'Ícone salvo.' : 'Ícone removido.') + later)
    await refresh('state')
    return good
  }
  const drop = {
    onDragOver: (event: DragEvent) => { event.preventDefault(); setOver(true) }, onDragLeave: () => setOver(false),
    onDrop: (event: DragEvent) => { event.preventDefault(); setOver(false); void bring(event.dataTransfer.files[0]) }
  }
  return <Block title="Na lista de servidores" note="como aparece no Minecraft">
    <Preview name={server.name} motd={motd} icon={data?.icon} count={players?.count || 0} most={most} cut={setCut}/>
    <p className="faint under">O nome em branco é o que cada jogador escreve quando adiciona o servidor.</p>
    <div className="listing">
      <div className="field"><label htmlFor="motd">Mensagem (MOTD)</label>
        <div className="paints" role="toolbar" aria-label="Cor e estilo">{/* without taking the cursor out of the message */}
          <div>{COLORS.map(([code, name]) => <button key={code} type="button" className={'paint c' + code} data-tip={`${name}, §${code}`} aria-label={name} onMouseDown={event => event.preventDefault()} onClick={() => mark(code)}/>)}</div>
          <div>{STYLES.map(([code, name, icon]) => <Button key={code} small look="quiet" icon={icon} title={`${name}, §${code}`} onMouseDown={event => event.preventDefault()} onClick={() => mark(code)}/>)}</div></div>
        <textarea ref={box} id="motd" className="area" rows={2} maxLength={LONGEST} spellCheck={false} value={motd} onChange={event => change(event.target.value.split('\n').slice(0, 2).join('\n'))}/>
        <small className={cut ? 'bad' : undefined}>{cut ? 'Não cabe em duas linhas: o jogo corta o que sobra.' : 'Até duas linhas. Marque um trecho para mudar só a cor dele.'}</small></div>
      <div className="field"><span>Ícone</span>
        <div className={'face-drop' + (over ? ' over' : '')} {...drop}>
          <button type="button" className="face" aria-label={data?.icon ? 'Trocar o ícone' : 'Enviar um ícone'} onClick={() => file.current!.click()}>{data?.icon ? <img src={'data:image/png;base64,' + data.icon} alt=""/> : <ImageIcon size={26} strokeWidth={1.5} aria-hidden/>}</button>
          <div><Button small icon={Upload} disabled={busy} onClick={() => file.current!.click()}>{data?.icon ? 'Trocar imagem' : 'Enviar imagem'}</Button>
            {(data?.icon || data?.wrong) && <Button small look="quiet" icon={Trash2} title="Remover o ícone" disabled={busy} onClick={async () => { if (await ask('Remover o ícone?', 'O servidor volta a aparecer com o ícone comum do Minecraft.', 'Remover')) void send('') }}/>}</div>
          <input ref={file} type="file" accept="image/*" hidden onChange={event => { void bring(event.target.files?.[0]); event.target.value = '' }}/></div>
        <small className={data?.wrong ? 'bad' : undefined}>{data?.wrong ? 'O server-icon.png que está na pasta não é um PNG de 64 por 64 pixels, e o jogo o ignora. Envie por aqui.' : 'Qualquer imagem, de qualquer tamanho: ela é convertida para o PNG de 64 por 64 pixels que o jogo pede.'}</small></div>
    </div>
    {picture && <Crop image={picture} busy={busy} close={() => setPicture(undefined)} send={async icon => { if (await send(icon)) setPicture(undefined) }}/>}</Block>
}

/** How the picture looks after it is converted. */
function Crop({image, busy, send, close}: {image: HTMLImageElement, busy: boolean, send: (icon: string) => void, close: () => void}) {
  const [fit, setFit] = useState<Fit>('fill'), {width, height} = sizeOf(image), icon = convert(image, fit)
  return <Modal className="slim" title="Novo ícone" about={width === height ? undefined : 'A imagem não é quadrada. Escolha como ela entra.'} close={close} foot={<><Button onClick={close}>Cancelar</Button><Button look="main" disabled={busy} data-first onClick={() => send(icon)}>Usar este ícone</Button></>}>
    <div className="stack crop">
      <div className="faces"><img src={'data:image/png;base64,' + icon} width={192} height={192} alt="O ícone de perto"/><figure><img src={'data:image/png;base64,' + icon} width={64} height={64} alt=""/><figcaption>No jogo</figcaption></figure></div>
      {width !== height && <Choices label="Como a imagem entra" options={[['fill', 'Cortar as bordas'], ['whole', 'Mostrar inteira']] as const} value={fit} change={setFit}/>}</div></Modal>
}
