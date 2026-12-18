import { useEffect, useState } from 'react';

/** 0.3.15: PC auto-update notice. Downloads quietly; only says something once the new version is ready. */
export function UpdateBanner() {
  const bridge = typeof window !== 'undefined' ? window.nullUpdate : undefined;
  const [s, setS] = useState<NullUpdateStatus | null>(null);
  const [hidden, setHidden] = useState(false);
  useEffect(() => { if (!bridge) return; void bridge.status().then(setS); return bridge.onStatus(setS); }, [bridge]);
  if (!bridge || !s || s.state !== 'ready' || hidden) return null;
  return (
    <div className="team-msg update-msg" role="status" data-testid="update-banner">
      <span className="team-msg-mark">↑</span>
      <div><b>NULL {s.version} is ready</b><p className="faint">It installs when you close NULL, or restart now. Your progress is kept.</p></div>
      <button className="btn small primary" onClick={() => void bridge.restart()}>Restart now</button>
      <button className="btn small" onClick={() => setHidden(true)}>Later</button>
    </div>
  );
}
