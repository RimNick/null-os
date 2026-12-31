import { StrictMode, Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { isMobileDevice } from './mobile/Mobile';
import { reportError, watchErrors } from './state/services';
import './styles/base.css';
import './styles/app.css';
import './styles/v036.css';
import './styles/avatar.css';
import './styles/coin.css';
import './styles/loading.css';
import './styles/collection.css';
import './finish/finish.css';
import './loot/loot.css';
import './glide/glide.css';
import desktopLayout from './styles/clean.css?inline';
import desktopMotion from './styles/motion.css?inline';
import desktopBold from './styles/bold.css?inline';
import desktopClient from './styles/client.css?inline';
import desktopPlay from './styles/play.css?inline';
import desktopPolish from './styles/polish.css?inline';
import desktopDialogs from './styles/dialogs.css?inline';
import desktopRooms from './styles/rooms.css?inline';
import desktopFit from './styles/fit.css?inline';
import desktopSite from './styles/sitelook.css?inline';
import desktopMatch from './styles/matchlook.css?inline';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import '@fontsource/chakra-petch/latin-500.css';
import '@fontsource/chakra-petch/latin-600.css';

watchErrors();

/** Last-resort error boundary: the match itself is recoverable from local storage after a reload. */
class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { reportError(error); }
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

/**
 * Small-screen preview: below 1100px wide (phones, tablets, narrow panes) the desktop layout is rendered
 * on a fixed 1600×900 stage and scaled to fit, so the game looks as it does on PC. The desktop app never hits this.
 */
const root = document.getElementById('root')!;
function fitStage() {
  // Use the screen-limited width: on phones wide content can enlarge the layout viewport.
  const w = Math.min(window.innerWidth, window.visualViewport?.width ?? Infinity, screen.width || Infinity);
  const h = Math.min(window.innerHeight, window.visualViewport?.height ?? Infinity, screen.height || Infinity);
  const small = w < 1100;
  document.documentElement.classList.toggle('stage-mode', small);
  if (!small) { root.style.transform = ''; return; }
  const s = Math.min(w / 1600, h / 900);
  root.style.transform = `translate(${(w - 1600 * s) / 2}px, ${(h - 900 * s) / 2}px) scale(${s})`;
}
// 0.4.0: phones get the real mobile interface instead of the scaled desktop stage.
if (isMobileDevice()) document.documentElement.classList.add('mobile');
else {
  // 0.3.29: the desktop layout and motion rules restyle shared classes (.seg, .btn), so phones never load them.
  const desktop = document.createElement('style');
  desktop.textContent = desktopLayout + desktopMotion + desktopBold + desktopClient + desktopPlay + desktopPolish + desktopDialogs + desktopRooms + desktopFit + desktopSite + desktopMatch;
  document.head.append(desktop);
  fitStage();
  window.addEventListener('resize', fitStage);
  window.visualViewport?.addEventListener('resize', fitStage);
}

createRoot(root).render(
  <StrictMode><Boundary><App /></Boundary></StrictMode>,
);
