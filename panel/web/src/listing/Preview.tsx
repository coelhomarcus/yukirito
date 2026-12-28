import {Image as ImageIcon} from 'lucide-react'
import {useEffect, useLayoutEffect, useRef, useState} from 'react'
import {cx} from '../ui/looks'
import {shades, type Shade} from './motd'

const THICK = 'decoration-(length:--spacing) underline-offset-(--spacing) [text-decoration-skip-ink:none]', UNDER = 'underline ' + THICK
/** The colors and the styles of the game, by what motd.ts calls them. */
export const GAME: Record<string, string> = {
  c0: 'text-game-0', c1: 'text-game-1', c2: 'text-game-2', c3: 'text-game-3', c4: 'text-game-4', c5: 'text-game-5', c6: 'text-game-6', c7: 'text-game-7',
  c8: 'text-game-8', c9: 'text-game-9', ca: 'text-game-a', cb: 'text-game-b', cc: 'text-game-c', cd: 'text-game-d', ce: 'text-game-e', cf: 'text-game-f',
  sl: 'font-bold', so: 'italic', sn: UNDER, sm: 'line-through ' + THICK
}

/** Here the unit of every measure is one dot of the game, a whole number of pixels, or the letters blur. */
const ENTRY = 'relative mx-auto h-32 w-305 overflow-hidden font-game text-[length:calc(var(--spacing)*8)] leading-9 tracking-normal whitespace-pre text-[#808080] [--spacing:2px] [font-kerning:none] [font-synthesis:none] @min-[940px]:[--spacing:3px] @max-[641px]:[--spacing:1px]'
/** A line of the server list of Minecraft Java, in its measures: everything is in dots of the game. @see cut if the text didn't fit, which the game cuts */
export function Preview({name, motd, icon, count, most, cut}: {name: string, motd: string, icon?: string, count: number, most: string, cut: (is: boolean) => void}) {
  const text = useRef<HTMLDivElement>(null), tell = useRef(cut)
  tell.current = cut
  useLayoutEffect(() => {
    let here = true
    const measure = () => here && text.current && tell.current(text.current.scrollHeight > text.current.clientHeight + 2)
    measure()
    void document.fonts.ready.then(measure) //before the font arrives, the measures are of another one
    return () => { here = false }
  }, [motd])
  return <div className="@container rounded-field bg-back py-7 max-md:py-5"><div className={ENTRY} role="img" aria-label={`Na lista do jogo: ${name}, ${motd.replace(/§./gs, '')}, ${count} de ${most} jogadores`}>
    <div className="absolute top-0 left-0 grid size-32 place-items-center overflow-hidden bg-raised text-faint">{icon ? <img className="size-full [image-rendering:pixelated]" src={'data:image/png;base64,' + icon} alt=""/> : <ImageIcon className="size-1/2" strokeWidth={1.5} aria-hidden/>}</div>
    <p className="absolute top-0 right-75 left-35 overflow-hidden text-white">{name}</p>
    <p className="absolute top-0 right-17 text-game-7">{count}<i className="text-game-8 not-italic">/</i>{most}</p><Signal/>
    <div className="absolute top-11 left-35 h-19 w-271 overflow-hidden wrap-anywhere whitespace-pre-wrap" ref={text}>{shades(motd).map((line, i) => <p key={i} className="min-h-9">{line.map((piece, at) => <Piece key={at} {...piece}/>)}</p>)}</div>
  </div></div>
}

const Piece = ({text, look}: Shade) => <span className={cx(...look.split(' ').map(one => GAME[one]), look.includes('sn') && look.includes('sm') && '[text-decoration-line:underline_line-through]!')}>{look.includes('sk') ? <Scrambled text={text}/> : text}</span>

/** The letters of §k change without stopping, always to another one of the same width. */
const WIDTHS = ['!,.:;|i\'', 'l`', 'It[]"()*{}', 'fk<>', 'ABCDEFGHJKLMNOPQRSTUVWXYZabcdeghjmnopqrsuvwxyz0123456789#$%&+-/=?^_']
function Scrambled({text}: {text: string}) {
  const [, turn] = useState(0)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const clock = setInterval(() => turn(now => now + 1), 80)
    return () => clearInterval(clock)
  }, [])
  return [...text].map(letter => {
    const same = WIDTHS.find(all => all.includes(letter))
    return same ? same[Math.floor(Math.random() * same.length)] : letter
  }).join('')
}

/** The five bars of who is close to the server. */
const Signal = () => <svg className="absolute top-0 right-0 h-8 w-10" viewBox="0 0 10 8" shapeRendering="crispEdges" aria-hidden>{[0, 1, 2, 3, 4].map(i => <g key={i}><rect x={i * 2} y={4 - i} width={1} height={3 + i} fill="#1fe03c"/><rect x={i * 2 + 1} y={5 - i} width={1} height={3 + i} fill="#0b7a1c"/></g>)}</svg>
