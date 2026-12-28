import type {ReactNode} from 'react'
import {cx} from '../ui/looks'

/** Where the pages are: all of the same width, in the middle of the screen. @param filled down to the end of the screen, only for the editor of files */
export const Page = ({filled, children}: {filled?: boolean, children: ReactNode}) => <main className={cx('frame pt-6 pb-8 max-md:pt-4.5 max-md:pb-7', filled && 'flex min-h-[480px] flex-1 flex-col max-md:min-h-[calc(100dvh-120px)]')}>{children}</main>
