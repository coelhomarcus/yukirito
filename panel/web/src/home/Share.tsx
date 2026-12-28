import {cx} from '../ui/looks'
import {size} from '../words'

const NOT_DISK = 'É a memória que ele usa enquanto está ligado, e não o espaço em disco.'

/** The square with the color of what is written next to it. */
const KEY = 'before:mr-2 before:inline-block before:size-2 before:rounded-[3px] '
/** How much of the machine's RAM those that are on already reserved, how much this one takes and how much is left. */
export function Share({takes, room, whole}: {takes: number, room?: number, whole?: number}) {
  if (room === undefined || !whole) return <p className="text-faint">{NOT_DISK} Com o que o Java usa à parte, reserva {size(takes)} de RAM.</p>
  const part = (mb: number) => ({width: Math.max(0, Math.min(100, mb / whole * 100)) + '%'}), over = takes > room
  return <div className="-mt-1.5"><i className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-raised" role="img" aria-label={`Este servidor reserva ${size(takes)} dos ${size(whole)} de RAM da máquina`}><i className="h-full bg-picked transition-[width] duration-250 ease-soft" style={part(whole - room)}/><i className={cx('h-full transition-[width] duration-250 ease-soft', over ? 'bg-yellow' : 'bg-data')} style={part(Math.min(takes, room))}/></i>
    <p className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-md text-soft"><span className={KEY + 'before:bg-picked'}>Outros servidores ligados {size(whole - room)}</span><span className={KEY + (over ? 'before:bg-yellow' : 'before:bg-data')}>Este servidor {size(takes)}</span><span className={KEY + 'before:shadow-[inset_0_0_0_1.5px_var(--color-lit)]'}>{over ? 'Não cabe' : `RAM livre ${size(room - takes)}`}</span></p>
    <small className="mt-2 block text-sm text-faint">{NOT_DISK} O Java toma um pouco além do que você escolhe.</small></div>
}
