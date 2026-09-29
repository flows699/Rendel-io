import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

/**
 * Catches render-phase errors anywhere below it. Without this, a single thrown
 * error unmounts the whole tree and leaves a blank white page — the worst
 * possible outcome during a live demo.
 *
 * A class component by necessity: getDerivedStateFromError and
 * componentDidCatch have no hook equivalent.
 *
 * Mounted above the router (see main.tsx), so it has no router context — the
 * "Kezdőlap" action is a plain link that reloads the app and thereby discards
 * whatever state produced the error.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Elkapott render-hiba:', error, info.componentStack)
  }

  handleRetry = () => {
    this.setState({ error: null })
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-4 text-center">
        <h1 className="text-2xl font-medium">Hiba történt</h1>
        <p className="max-w-sm text-muted-foreground">
          Váratlan hiba lépett fel. Próbáld újra, vagy térj vissza a főoldalra.
        </p>
        {import.meta.env.DEV && (
          <pre className="max-h-64 max-w-full overflow-auto rounded-md border bg-muted p-3 text-left text-xs text-muted-foreground">
            {error.stack ?? error.message}
          </pre>
        )}
        <div className="flex flex-wrap justify-center gap-2">
          <Button className="h-11" onClick={this.handleRetry}>
            Újrapróbálom
          </Button>
          <Button asChild variant="outline" className="h-11">
            <a href="/">Kezdőlap</a>
          </Button>
        </div>
      </div>
    )
  }
}
