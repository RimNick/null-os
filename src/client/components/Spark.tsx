/** Small line chart (no axes). Colours come from CSS classes so themes apply. */
export function Spark({ series, height = 120, baseline, className = '' }: { series: Array<{ values: number[]; cls?: string }>; height?: number; baseline?: number; className?: string }) {
  const all = series.flatMap((s) => s.values).concat(baseline !== undefined ? [baseline] : []);
  if (!all.length) return null;
  let lo = Math.min(...all), hi = Math.max(...all);
  const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.01 || 1;
  lo -= pad; hi += pad;
  const W = 600, H = height;
  const y = (v: number) => (1 - (v - lo) / (hi - lo)) * H;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={`spark ${className}`} style={{ height }}>
      {baseline !== undefined && <line x1="0" x2={W} y1={y(baseline)} y2={y(baseline)} className="spark-base" />}
      {series.map((s, k) => {
        const n = s.values.length;
        const step = Math.max(1, Math.floor(n / 300));
        let d = '';
        for (let i = 0; i < n; i += step) d += `${d ? 'L' : 'M'}${((i / Math.max(1, n - 1)) * W).toFixed(1)} ${y(s.values[i]).toFixed(1)}`;
        if (n > 1) d += `L${W} ${y(s.values[n - 1]).toFixed(1)}`;
        return <path key={k} d={d} pathLength={1} className={`spark-line ${s.cls ?? ''}`} vectorEffect="non-scaling-stroke" />;
      })}
    </svg>
  );
}

/** Page header used by every non-match screen. */
export function PageHead({ eyebrow, title, sub, children }: { eyebrow?: string; title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <header className="page-head">
      <div>
        {eyebrow && <div className="caps page-eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </header>
  );
}
