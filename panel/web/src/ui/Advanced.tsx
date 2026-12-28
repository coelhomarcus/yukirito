import {ChevronRight} from 'lucide-react'

/** What few people change, behind a line that opens: the class of the <details>, and what goes in its <summary> before the name. */
export const ADVANCED = 'group [&>summary]:flex [&>summary]:min-h-8 [&>summary]:w-fit [&>summary]:cursor-pointer [&>summary]:list-none [&>summary]:items-center [&>summary]:gap-2 [&>summary]:rounded-lg [&>summary]:font-medium [&>summary]:text-soft [&>summary]:hover:text-ink open:[&>summary]:mb-3.5'
export const Opens = () => <ChevronRight className="transition-[rotate] duration-200 ease-soft group-open:rotate-90" size={16} aria-hidden/>
