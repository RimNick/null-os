import type { ReactNode } from 'react';
import type { EmblemId } from '../art/emblems';
import { Emblem } from './Reward';

/** What a list shows while it has nothing in it: a mark, one line, what to do next, and the button that does it. */
export function Empty({ icon, title, children, action }: { icon: EmblemId; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="nil">
      <Emblem id={icon} />
      <div className="nil-text"><b>{title}</b>{children && <p>{children}</p>}</div>
      {action}
    </div>
  );
}

/** A whole page that has nothing in it yet: what will stand here, and the way to the first one. */
export function EmptyPage({ mark, title, children, action, onAction }: { mark: EmblemId; title: string; children: ReactNode; action?: string; onAction?: () => void }) {
  return <div className="nil-page"><Emblem id={mark} /><h2>{title}</h2><p>{children}</p>{action && onAction && <button className="btn primary big" onClick={onAction}>{action}</button>}</div>;
}
