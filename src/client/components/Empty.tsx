import type { ReactNode } from 'react';
import { Icon } from './Icon';

/** What a list shows while it has nothing in it: a mark, one line, what to do next, and the button that does it. */
export function Empty({ icon, title, children, action }: { icon: Parameters<typeof Icon>[0]['name']; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="nil">
      <span className="nil-mark"><Icon name={icon} size={24} /></span>
      <div className="nil-text"><b>{title}</b>{children && <p>{children}</p>}</div>
      {action}
    </div>
  );
}
