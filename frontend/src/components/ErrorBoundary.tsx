import { Component, type ReactNode } from 'react'
import { Doorway } from './Bird'
import { Button } from './ui'

/** Last resort for a rendering error or a page chunk that fails to load (often after an update). */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main role="alert" className="grid min-h-dvh place-content-center justify-items-center gap-5 p-6 text-center">
        <Doorway mood="alert" className="h-44 w-44" />
        <h1 className="font-display text-3xl">This page broke</h1>
        <p className="max-w-sm text-muted">Your gateway keeps running. Reload the page, and if it breaks again check that the dashboard and the gateway are the same version.</p>
        <Button onClick={() => window.location.reload()}>Reload</Button>
      </main>
    )
  }
}
