import {Bug} from 'lucide-react'
import {Component, type ReactNode} from 'react'
import {Button, Empty} from '../ui'

/** An error in a page stays in it: the menu and the others go on working. @param at the address: when it changes, it tries again */
export class Safe extends Component<{children: ReactNode, at: string}, {failed: boolean}> {
  override state = {failed: false}
  static getDerivedStateFromError = () => ({failed: true})
  override componentDidUpdate(before: {at: string}) {
    if (this.state.failed && before.at !== this.props.at) this.setState({failed: false})
  }
  override render = () => !this.state.failed ? this.props.children
    : <Empty icon={Bug}>Esta página falhou.<span className="mt-3 block"><Button onClick={() => location.reload()}>Recarregar</Button></span></Empty>
}
