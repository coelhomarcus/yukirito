// The classes that more than one piece uses. What is used only once is written where it is used.

/** Joins classes, leaving out what is false. */
export const cx = (...all: (string | false | undefined)[]) => all.filter(Boolean).join(' ')

export type Look = 'main' | 'go' | 'danger' | 'quiet' | 'risky'
const LOOKS: Record<Look | 'plain', string> = {
  plain: 'bg-raised text-ink not-disabled:hover:bg-hover',
  main: 'bg-ink text-on-ink not-disabled:hover:bg-white',
  go: 'bg-green-fill text-white not-disabled:hover:bg-green-lit',
  /* the full red is for the confirmation */
  danger: 'bg-red-fill text-white not-disabled:hover:bg-red-lit',
  quiet: 'text-soft not-disabled:hover:bg-white/8 not-disabled:hover:text-ink',
  /* what touches who is playing or erases something */
  risky: 'bg-red/14 text-[#ff8d91] not-disabled:hover:bg-red-fill not-disabled:hover:text-white'
}
/** A pill that sinks a little when pressed. For what isn't a <Button>, like a link. */
export const buttonLook = ({look, small, icon}: {look?: Look, small?: boolean, icon?: boolean} = {}) => cx(
  'inline-flex items-center justify-center rounded-full font-medium tracking-press whitespace-nowrap transition disabled:cursor-default disabled:opacity-45 max-md:min-h-11', LOOKS[look || 'plain'], small ? 'min-h-8 text-md' : 'min-h-10',
  icon ? 'flex-none not-disabled:active:scale-92 max-md:w-11 ' + (small ? 'w-8' : 'w-10') : 'gap-2 not-disabled:active:scale-96 [&>svg:first-child]:-ml-1 ' + (small ? 'px-3.5' : 'px-4.5'))
/** At the end of a row, what touches the column is the icon, and not the air around it. */
export const AT_END = '-mr-[11px] max-md:-mr-[13px]'

/** A field: filled, without a border, with a thick outline on focus. With smaller letters, the iPhone zooms the page when it is touched. */
export const FIELD = 'min-w-0 bg-raised font-normal text-ink outline-2 -outline-offset-2 outline-transparent transition-colors placeholder:text-faint not-disabled:hover:bg-hover focus-visible:bg-page focus-visible:outline-ink aria-invalid:outline-red! user-invalid:outline-red! disabled:opacity-60 max-md:text-[16px]'
export const AREA = FIELD + ' min-h-21 w-full resize-y rounded-field px-4 py-3'

/** A subject of the page. A <Block> has its name too. */
export const SURFACE = 'min-w-0 rounded-surface bg-card px-pad pt-4.5 pb-5.5'
/** What floats and opens from a button. */
export const MENU = 'rounded-menu bg-float p-1.5 shadow-menu animate-pop'
/** What opens above the page. */
export const WINDOW = 'm-auto rounded-window bg-float text-ink shadow-window open:animate-pop backdrop:animate-fade backdrop:bg-black/72'

/** An item of a list, divided from the next one by a line. */
export const DIVIDED = 'border-b border-line last:border-b-0'
export const LINE = DIVIDED + ' flex min-h-15 items-center gap-3.5 py-2 max-md:gap-3'
/** A link in the middle of the text: its line lights up under the mouse. */
export const LINK = 'font-medium text-ink underline decoration-white/25 decoration-1 underline-offset-3 transition-colors hover:decoration-current'
/** The name of something in a table, which opens it. */
export const NAME = 'font-medium hover:underline hover:decoration-1 hover:underline-offset-3'
/** The bar with what is left to do, which follows the page. */
export const PENDING = 'sticky bottom-5 z-5 col-span-full mx-auto mt-6 flex w-fit max-w-full animate-toast items-center gap-2 justify-self-center rounded-[28px] bg-raised py-2 pr-2 pl-5.5 font-medium shadow-notice max-md:bottom-[calc(12px+env(safe-area-inset-bottom))] max-md:w-full'
