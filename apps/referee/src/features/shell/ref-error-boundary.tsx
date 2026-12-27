import { Component, type ErrorInfo, type ReactNode } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import { RefStatusPage } from "./ref-status-page"

type Props = {
  t: (key: RefereeMessageKey) => string
  onHome: () => void
  children: ReactNode
}

type State = { error: Error | null }

/** Catches render errors and shows the branded 500 surface. */
export class RefErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Referee render error:", error, info.componentStack)
  }

  render() {
    if (this.state.error) {
      return (
        <RefStatusPage
          kind="error"
          t={this.props.t}
          onHome={() => {
            this.setState({ error: null })
            this.props.onHome()
          }}
          onRetry={() => this.setState({ error: null })}
          digest={this.state.error.message?.slice(0, 120)}
        />
      )
    }
    return this.props.children
  }
}
