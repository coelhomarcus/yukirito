import type {ReactNode} from 'react'

/** A cube seen from above, centered at (x, y): the top face, the left one and the right one. */
const cube = (x: number, y: number, r: number) => {
  const w = r * .866, h = r / 2
  return {top: `M${x} ${y - r}l${w} ${h}-${w} ${h}-${w}-${h}z`, left: `M${x - w} ${y - h}l${w} ${h}v${r}l-${w}-${h}z`, right: `M${x + w} ${y - h}l-${w} ${h}v${r}l${w}-${h}z`}
}
const block = cube(16, 16.2, 10.6), comet = cube(12, 16, 7.4)

/**
 * The mark of each program, and of GitHub, in its color. They are our own drawings, which recall each brand without copying its files.
 */
const MARKS: Record<string, {tile: string, art: ReactNode}> = {
  paper: {tile: '#2b62e3', art: <><path fill="#fff" d="m26.2 5.8-21 9 6.6 3.4z"/><path fill="#a9c1ff" d="m26.2 5.8-14.4 12.4 1 7.6 2.6-6z"/><path fill="#dce6ff" d="m26.2 5.8-10.8 14L22 23.6z"/><path fill="#7f9ff2" d="m12.8 25.8 2.6-6 2.7 1.6z"/></>},
  purpur: {tile: '#4a2880', art: <><path fill="#d9b8fb" d={block.top}/><path fill="#a56fe6" d={block.left}/><path fill="#8550cc" d={block.right}/>
    <path fill="none" stroke="#4a2880" strokeWidth="1.3" d="M6.8 10.9 16 16.2l9.2-5.3M16 16.2v10.6M20.6 8.25l-9.2 5.3v10.6M11.4 8.25l9.2 5.3v10.6M6.8 16.2l9.2 5.3 9.2-5.3"/></>},
  vanilla: {tile: '#2c4a1e', art: <><path fill="#8a5c3b" d={block.left}/><path fill="#6b452b" d={block.right}/><path fill="#8fd453" d={block.top}/>
    <path fill="#6fb53a" d="m6.8 10.9 9.2 5.3v4.1l-3.1-1.8v-2l-3 -1.7v2.3l-3.1-1.8z"/><path fill="#5a9a2d" d="M25.2 10.9 16 16.2v4.1l3.1-1.8v-2.3l3-1.7v1.6l3.1-1.8z"/></>},
  fabric: {tile: '#5b4d36', art: <g transform="rotate(-10 16 16)"><path fill="#eee3c6" d="M7.6 7.6 9 6.45 10.4 7.6 11.8 6.45 13.2 7.6 14.6 6.45 16 7.6 17.4 6.45 18.8 7.6 20.2 6.45 21.6 7.6 23 6.45 24.4 7.6 25.55 9 24.4 10.4 25.55 11.8 24.4 13.2 25.55 14.6 24.4 16 24.4 17.4 17.4 24.4 16 24.4 14.6 25.55 13.2 24.4 11.8 25.55 10.4 24.4 9 25.55 7.6 24.4 6.45 23 7.6 21.6 6.45 20.2 7.6 18.8 6.45 17.4 7.6 16 6.45 14.6 7.6 13.2 6.45 11.8 7.6 10.4 6.45 9z"/><path fill="#b9a778" d="M24.4 17.4H17.4V24.4z"/><path fill="none" stroke="#a08d60" strokeWidth="1.2" strokeDasharray="2.2 1.5" d="M10.6 21.6v-11h10.8v6.4"/></g>},
  forge: {tile: '#1f3050', art: <><path fill="#e3a75c" d="M4.4 10.8h5V9h18.2v3.8c-4.7.1-7.3 1.8-7.3 4.4 0 1.8 1.2 2.9 3.4 3.2v3.4H9.9v-3.4c2.2-.3 3.4-1.4 3.4-3.2 0-2.9-3.9-4.3-8.9-6.4z"/><path fill="#f7cf97" d="M9.4 9h18.2v1.9H9.4z"/></>},
  neoforge: {tile: '#53260f', art: <><path fill="#ec8438" d="m5.8 5.6 6.2 4h8l6.2-4v11.2l-4.6 5.9-5.6 4.1-5.6-4.1-4.6-5.9z"/><path fill="#8a3f16" d="m7.6 9 3 2-3 3zm16.8 0-3 2 3 3z"/><path fill="#fdf0de" d="m5.8 15.6 6.4 2L16 22l3.8-4.4 6.4-2v1.2l-4.6 5.9-5.6 4.1-5.6-4.1-4.6-5.9z"/><path fill="#2a1207" d="M10.6 13.4h2.3v3h-2.3zm8.5 0h2.3v3h-2.3zM14.4 21.4h3.2v1.7L16 24.5l-1.6-1.4z"/></>},
  velocity: {tile: '#0a7f98', art: <><path fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" d="M15 11.6h9.2M17 16h10M15 20.4h6.2"/><path fill="none" stroke="#9fe3f0" strokeWidth="2.6" strokeLinecap="round" d="M25.2 20.4h.1"/><path fill="#fff" stroke="#0a7f98" strokeWidth="1.4" d={comet.top + comet.left + comet.right} strokeLinejoin="round"/></>},
  github: {tile: '#30363d', art: <><circle cx="16" cy="16" r="11.4" fill="#fff"/><path fill="#30363d" d="M10.1 8.4c1.5 0 2.9.7 4 1.5a12 12 0 0 1 3.8 0c1.1-.8 2.5-1.5 4-1.5.6 1.5.5 2.8.2 3.7.9 1 1.4 2.3 1.4 3.8 0 4-2.4 5.3-5.1 5.7.6.6.9 1.5.9 2.7V28h-6.6v-2.1c-2.6.5-3.4-1-4-2-.4-.7-.9-1-1.4-1.3.9-.5 1.9 0 2.6 1 .7 1 1.4 1.3 2.8.9.1-.9.4-1.5.8-1.9-2.7-.4-5.1-1.7-5.1-5.7 0-1.5.5-2.8 1.4-3.8-.3-.9-.4-2.2.2-3.7z"/></>},
  custom: {tile: '#3d3d42', art: <><path fill="none" stroke="#f5a14b" strokeWidth="2" strokeLinecap="round" d="M12 6.6c-1.5 1.5 1.5 2.6 0 4.3M17 6.6c-1.5 1.5 1.5 2.6 0 4.3"/><path fill="none" stroke="#d6d6da" strokeWidth="2.2" d="M20.8 15.3h1.7a2.7 2.7 0 0 1 0 5.4h-1.9"/><path fill="#f5f5f7" d="M7.2 13.6h14.2v6a5.6 5.6 0 0 1-5.6 5.6h-3a5.6 5.6 0 0 1-5.6-5.6z"/></>}
}
const UNKNOWN = MARKS.custom!

/** The mark of the program of a server. Its name is always written next to it. */
export function Mark({software, size = 48, className = ''}: {software: string, size?: number, className?: string}) {
  const {tile, art} = MARKS[software] || UNKNOWN
  return <svg className={'flex-none ' + className} viewBox="0 0 32 32" width={size} height={size} aria-hidden><rect width="32" height="32" rx="9" fill={tile}/>{art}</svg>
}
