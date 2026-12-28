import {Image as ImageIcon} from 'lucide-react'
import {useEffect, useLayoutEffect, useRef, useState} from 'react'
import {shades, type Shade} from './motd'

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
  return <div className="listed"><div className="entry" role="img" aria-label={`Na lista do jogo: ${name}, ${motd.replace(/§./gs, '')}, ${count} de ${most} jogadores`}>
    <div className="face">{icon ? <img src={'data:image/png;base64,' + icon} alt=""/> : <ImageIcon strokeWidth={1.5} aria-hidden/>}</div>
    <p className="name">{name}</p>
    <p className="count">{count}<i>/</i>{most}</p><Signal/>
    <div className="motd" ref={text}>{shades(motd).map((line, i) => <p key={i}>{line.map((piece, at) => <Piece key={at} {...piece}/>)}</p>)}</div>
  </div></div>
}

const Piece = ({text, look}: Shade) => <span className={look}>{look.includes('sk') ? <Scrambled text={text}/> : text}</span>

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
const Signal = () => <svg className="signal" viewBox="0 0 10 8" shapeRendering="crispEdges" aria-hidden>{[0, 1, 2, 3, 4].map(i => <g key={i}><rect x={i * 2} y={4 - i} width={1} height={3 + i} fill="#1fe03c"/><rect x={i * 2 + 1} y={5 - i} width={1} height={3 + i} fill="#0b7a1c"/></g>)}</svg>
