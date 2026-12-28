import {Bug} from 'lucide-react'
import {Component, type ReactNode} from 'react'
import {Button} from '../ui'

/** Um erro numa página fica nela: o menu e as outras continuam funcionando. @param at o endereço: ao mudar, tenta de novo */
export class Safe extends Component<{children: ReactNode, at: string}, {failed: boolean}> {
  override state = {failed: false}
  static getDerivedStateFromError = () => ({failed: true})
  override componentDidUpdate(before: {at: string}) {
    if (this.state.failed && before.at !== this.props.at) this.setState({failed: false})
  }
  override render = () => !this.state.failed ? this.props.children
    : <div className="empty"><Bug size={30} strokeWidth={1.5} aria-hidden/><p>Esta página falhou.</p><Button onClick={() => location.reload()}>Recarregar</Button></div>
}
