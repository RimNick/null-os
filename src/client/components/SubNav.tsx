import type { ReactNode } from 'react';
import { emitAudio } from '../audio/hooks';

/** The strip of sections under the menu bar: every tab with more than one section uses this one component. */
export function SubNav<T extends string>({ tabs, active, onPick, label, children }: { tabs: ReadonlyArray<{ id: T; label: string; badge?: number }>; active: T; onPick: (t: T) => void; label: string; children?: ReactNode }) {
  return (
    <div className="subnav">
      <div className="subnav-tabs" role="tablist" aria-label={label}>
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={active === t.id} className={active === t.id ? 'on' : ''} onClick={() => { if (active !== t.id) emitAudio('ui.tab'); onPick(t.id); }} data-testid={`sub-${t.id}`}>
            {t.label}{!!t.badge && <span className="nav-badge mono">{t.badge}</span>}
          </button>
        ))}
      </div>
      {children && <div className="subnav-end">{children}</div>}
    </div>
  );
}
