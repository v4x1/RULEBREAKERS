import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * Catches render-time crashes and shows the error instead of a blank page.
 * A white screen gives players (and us) nothing to go on; this at least names
 * the problem and offers a reload.
 */
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('RULEBREAKERS crashed while rendering:', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="crash-screen" role="alert">
        <h1>Something broke — fitting, really</h1>
        <p>The game hit an unexpected error while drawing the screen.</p>
        <pre>{error.message}</pre>
        <button type="button" onClick={() => window.location.reload()}>
          Reload the game
        </button>
      </div>
    );
  }
}
