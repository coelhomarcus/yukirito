import {useEffect, type RefObject} from 'react'

/** Closes something with a click outside it or with Esc. */
export function useOutside(box: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return
    const press = (event: PointerEvent) => box.current?.contains(event.target as Node) || close()
    const key = (event: KeyboardEvent) => event.key === 'Escape' && close()
    addEventListener('pointerdown', press)
    addEventListener('keydown', key)
    return () => {
      removeEventListener('pointerdown', press)
      removeEventListener('keydown', key)
    }
  })
}
