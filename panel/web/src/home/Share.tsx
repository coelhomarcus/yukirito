import {size} from '../words'

const NOT_DISK = 'É a memória que ele usa enquanto está ligado, e não o espaço em disco.'

/** How much of the machine's RAM those that are on already reserved, how much this one takes and how much is left. */
export function Share({takes, room, whole}: {takes: number, room?: number, whole?: number}) {
  if (room === undefined || !whole) return <p className="faint">{NOT_DISK} Com o que o Java usa à parte, reserva {size(takes)} de RAM.</p>
  const part = (mb: number) => ({width: Math.max(0, Math.min(100, mb / whole * 100)) + '%'}), over = takes > room
  return <div className={'share' + (over ? ' over' : '')}><i role="img" aria-label={`Este servidor reserva ${size(takes)} dos ${size(whole)} de RAM da máquina`}><i style={part(whole - room)}/><i style={part(Math.min(takes, room))}/></i>
    <p><span className="others">Outros servidores ligados {size(whole - room)}</span><span className="this">Este servidor {size(takes)}</span><span className="left">{over ? 'Não cabe' : `RAM livre ${size(room - takes)}`}</span></p>
    <small>{NOT_DISK} O Java toma um pouco além do que você escolhe.</small></div>
}
