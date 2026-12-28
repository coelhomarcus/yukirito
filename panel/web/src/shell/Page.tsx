import type {ReactNode} from 'react'

/** Where the pages are: all of the same width, in the middle of the screen. */
export const Page = ({children}: {children: ReactNode}) => <main className="frame pt-6 pb-8 max-md:pt-4.5 max-md:pb-7">{children}</main>
