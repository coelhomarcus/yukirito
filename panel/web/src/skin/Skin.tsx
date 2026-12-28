import {useQuery} from '@tanstack/react-query'
import {useEffect, useRef, useState, type KeyboardEvent, type PointerEvent} from 'react'
import {api} from '../api/client'
import {Empty, Letter, Loading, Modal} from '../ui'
import {UserRound} from 'lucide-react'
import {drawFace, load} from './image'
import {stage} from './stage'

/** The panel already keeps the answer for a day: here it lasts while the page is open, except for the one that failed. */
const useSkin = (name: string) => useQuery({queryKey: ['skin', {name}], queryFn: ({signal}) => api('skin', {name}, signal), staleTime: query => query.state.data?.kind === 'SILENT' ? 60_000 : Infinity, refetchOnWindowFocus: true, refetchOnReconnect: true}).data

/** The head of a player, or the first letter of the name of who has no skin to show. */
export function Face({name}: {name: string}) {
  const code = useSkin(name)?.code, canvas = useRef<HTMLCanvasElement>(null), [drawn, setDrawn] = useState('')
  useEffect(() => {
    let left = false
    if (code) load(code).then(skin => {
      if (left || !canvas.current) return
      drawFace(canvas.current, skin)
      setDrawn(code)
    }, () => {})
    return () => { left = true }
  }, [code])
  return <span className="block size-8 flex-none" aria-hidden>{(!code || drawn !== code) && <Letter className="size-8 bg-raised text-md text-soft" of={name.replace(/^[.*]/, '')}/>}<canvas className="block size-full rounded-md [image-rendering:pixelated] [&[hidden]]:hidden" ref={canvas} width={8} height={8} hidden={!code || drawn !== code}/></span>
}

const WITHOUT = {
  STANDARD: 'Esta conta usa uma das skins padrão do Minecraft.',
  NOBODY: 'Nenhuma conta original do Minecraft tem este nome, então não há skin para mostrar.',
  SILENT: 'A Mojang não respondeu. Tente de novo daqui a pouco.',
  FLAT: 'Este navegador não mostra 3D.'
}

/** The window with the skin of a player in 3D. */
export function SkinWindow({name, close}: {name: string, close: () => void}) {
  const skin = useSkin(name), [failed, setFailed] = useState<'SILENT' | 'FLAT'>()
  const why = failed || (skin && skin.kind !== 'OWN' ? skin.kind : undefined)
  return <Modal size="slim" title={name} about={!why && 'Arraste para girar.'} close={close}>
    <div className="relative grid h-105 place-items-center overflow-hidden rounded-[20px] bg-raised max-md:h-[min(420px,60dvh)]">{why ? <Empty icon={UserRound}>{WITHOUT[why]}</Empty> : !skin?.code ? <Loading/> : <Figure name={name} code={skin.code} slim={!!skin.slim} fail={setFailed}/>}</div></Modal>
}

const calm = matchMedia('(prefers-reduced-motion: reduce)')

function Figure({name, code, slim, fail}: {name: string, code: string, slim: boolean, fail: (why: 'SILENT' | 'FLAT') => void}) {
  const canvas = useRef<HTMLCanvasElement>(null), turned = useRef({yaw: .5, pitch: .12}), [ready, setReady] = useState(false)
  useEffect(() => {
    let left = false, frame = 0, end = () => {}
    load(code).then(skin => {
      if (left) return
      const made = stage(canvas.current!, skin, slim)
      if (!made) return fail('FLAT')
      end = made.end
      setReady(true)
      const next = (time: number) => {
        made.draw(turned.current.yaw, turned.current.pitch, calm.matches ? 0 : time / 1000)
        frame = requestAnimationFrame(next)
      }
      frame = requestAnimationFrame(next)
    }, () => left || fail('SILENT'))
    return () => {
      left = true
      cancelAnimationFrame(frame)
      end()
    }
  }, [code, slim, fail])
  function turn(yaw: number, pitch: number) {
    turned.current = {yaw: turned.current.yaw + yaw, pitch: Math.max(-.7, Math.min(.7, turned.current.pitch + pitch))}
  }
  function key(event: KeyboardEvent) {
    const step = {ArrowLeft: [.25, 0], ArrowRight: [-.25, 0], ArrowUp: [0, -.15], ArrowDown: [0, .15]}[event.key]
    if (!step) return
    event.preventDefault()
    turn(step[0]!, step[1]!)
  }
  return <>{!ready && <Loading/>}<canvas className="absolute inset-0 size-full cursor-grab touch-none focus-visible:rounded-[20px] focus-visible:outline-3 focus-visible:-outline-offset-3 active:cursor-grabbing" ref={canvas} tabIndex={0} role="img" aria-label={`Skin de ${name}. As setas giram.`} onKeyDown={key}
    onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={(event: PointerEvent) => event.buttons & 1 && turn(event.movementX * -.012, event.movementY * .008)}/></>
}
