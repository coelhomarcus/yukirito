import {ArrowLeft, ClipboardCopy, Save, X} from 'lucide-react'
import {useEffect, useRef, useState, type KeyboardEvent, type MouseEvent} from 'react'
import {Button, Choice, copy, MenuAt} from '../ui'
import {cx} from '../ui/looks'
import {FileIcon} from './FileIcon'
import {named} from './work'

/** The open files. One with something to save has a dot in the place of its X. */
export function Tabs({tabs, now, unsaved, show, close, back, saveAll}: {tabs: readonly string[], now: string, unsaved: readonly string[], show: (path: string) => void, close: (paths: string[]) => void, back: () => void, saveAll: () => void}) {
  const row = useRef<HTMLDivElement>(null), [menu, setMenu] = useState<{x: number, y: number, path: string}>(), names = named(tabs)
  useEffect(() => { row.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block: 'nearest', inline: 'nearest'}) }, [now, tabs.length])
  useEffect(() => {
    const own = row.current!, turn = (event: WheelEvent) => { //the wheel only goes up and down, and the tabs to the sides
      if (event.deltaX || own.scrollWidth <= own.clientWidth) return
      event.preventDefault()
      own.scrollLeft += event.deltaY
    }
    own.addEventListener('wheel', turn, {passive: false})
    return () => own.removeEventListener('wheel', turn)
  }, [])
  function key(event: KeyboardEvent, i: number) {
    const to = event.key === 'ArrowRight' ? tabs[i + 1] : event.key === 'ArrowLeft' ? tabs[i - 1] : undefined
    if (event.key === 'Delete') close([tabs[i]!])
    if (!to) return
    event.preventDefault()
    row.current!.querySelectorAll<HTMLElement>('[role=tab]')[tabs.indexOf(to)]!.focus()
  }
  function open(event: MouseEvent, path: string) {
    event.preventDefault()
    setMenu({x: event.clientX, y: event.clientY, path})
  }
  const others = menu ? tabs.filter(tab => tab !== menu.path) : [], done = tabs.filter(tab => !unsaved.includes(tab))
  return <div className="flex flex-none items-center gap-1 border-b border-line bg-page px-2">
    <Button className="md:hidden" look="quiet" icon={ArrowLeft} title="Ver os arquivos" onClick={back}/>
    <div ref={row} role="tablist" aria-label="Arquivos abertos" className="flex min-w-0 flex-1 [scrollbar-width:none] gap-0.5 overflow-x-auto py-1.5">{tabs.map((path, i) => {
      const [name, folder] = names[i]!, left = unsaved.includes(path), here = path === now
      return <div key={path} className={cx('group/tab flex h-8.5 flex-none items-center rounded-[11px] transition-colors max-md:h-11', here ? 'bg-raised text-ink' : 'text-soft hover:bg-white/5 hover:text-ink')} onContextMenu={event => open(event, path)} onAuxClick={event => event.button === 1 && close([path])} onMouseDown={event => event.button === 1 && event.preventDefault()}>
        <button type="button" role="tab" aria-selected={here} aria-label={name + (folder && `, em ${folder}`) + (left ? ', falta salvar' : '')} tabIndex={here ? 0 : -1} title={path} className="flex h-full items-center gap-2 rounded-[11px] pr-1 pl-2.5 text-md whitespace-nowrap focus-visible:-outline-offset-2" onClick={() => show(path)} onKeyDown={event => key(event, i)}><FileIcon of={{name}}/>{name}{folder && <small className="text-sm text-faint">{folder}</small>}</button>
        <button type="button" tabIndex={-1} className="group/close mr-1 grid size-6.5 place-items-center rounded-full text-faint hover:bg-white/10 hover:text-ink max-md:size-9" data-tip={left ? 'Fechar, falta salvar' : 'Fechar'} aria-label={'Fechar ' + name} onClick={() => close([path])}>
          {left && <i className="size-2 rounded-full bg-yellow group-hover/close:hidden" aria-hidden/>}<X className={cx(left ? 'hidden group-hover/close:block' : !here && 'md:opacity-0 md:group-focus-within/tab:opacity-100 md:group-hover/tab:opacity-100')} size={15} aria-hidden/></button></div>
    })}</div>
    {unsaved.length > 1 && <Button small look="quiet" icon={Save} title="Salvar todos" className="md:hidden" onClick={saveAll}/>}{unsaved.length > 1 && <Button small look="quiet" icon={Save} className="max-md:hidden" onClick={saveAll}>Salvar todos ({unsaved.length})</Button>}
    {menu && <MenuAt x={menu.x} y={menu.y} close={() => setMenu(undefined)}><Choice icon={X} onClick={() => close([menu.path])}>Fechar</Choice>{others.length > 0 && <Choice icon={X} onClick={() => close(others)}>Fechar os outros</Choice>}{unsaved.length > 0 && done.length > 0 && <Choice icon={X} onClick={() => close(done)}>Fechar os que estão salvos</Choice>}
      <Choice icon={X} onClick={() => close([...tabs])}>Fechar todos</Choice><hr className="mx-3.5 my-1.5 border-line"/><Choice icon={ClipboardCopy} onClick={() => copy(menu.path, 'Caminho copiado.')}>Copiar o caminho</Choice></MenuAt>}
  </div>
}
