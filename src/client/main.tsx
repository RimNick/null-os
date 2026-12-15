import { StrictMode, Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/base.css';
import './styles/app.css';

/** Last-resort error boundary: the match itself is recoverable from local storage after a reload. */
class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash">
        <h1>NULL encountered an error</h1>
        <p className="dim">{this.state.error.message}</p>
        <p className="faint">Any in-progress local match has been saved and can be resumed after reloading.</p>
        <button className="btn primary" onClick={() => location.reload()}>Reload NULL</button>
      </div>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><Boundary><App /></Boundary></StrictMode>,
);
