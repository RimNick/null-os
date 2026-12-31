import { Figures } from '../components/Figures';
import { useEffect, useRef, useState } from 'react';
import { emitAudio, primeAudio, stopAudio } from '../audio/hooks';
import { signedUsd } from '../format';
import { paintVault, readyVault } from './vault';
import { landed, VAULT } from './vault-plan';
import './vault.css';

const MAX_PIXELS = 5_000_000;

/**
 * What you earned flies out of the number and into the vault of your Seasonal Bank, which shuts on it. Every note that
 * lands moves both numbers. `skip` jumps to the door slamming, so the total is always seen.
 */
export function VaultStage({ gain, before, after, skip, onDone }: { gain: number; before: number; after: number; skip: boolean; onDone: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null), sum = useRef<HTMLDivElement>(null), done = useRef(onDone), jump = useRef(false);
  done.current = onDone; jump.current = skip;
  const [n, setN] = useState(0), [shut, setShut] = useState(false);
  useEffect(() => {
    const el = cv.current!, ctx = el.getContext('2d');
    let raf = 0, last = performance.now(), t = 0, over = false, from = { y: 0, wide: 0 };
    const cues = [{ at: 0.05, e: 'bank.open' }, { at: VAULT.first, e: 'bank.pour' }, { at: VAULT.slam, e: 'bank.shut' }] as const;
    let next = 0;
    primeAudio('bank.open', 'bank.pour', 'bank.shut');
    const frame = (now: number) => {
      t += Math.min(0.1, (now - last) / 1000); last = now;
      if (jump.current && t < VAULT.slam) { t = VAULT.slam; next = 2; stopAudio('bank.open'); stopAudio('bank.pour'); }
      for (; next < cues.length && t >= cues[next].at; next++) emitAudio(cues[next].e);
      const w = el.clientWidth, h = el.clientHeight, k = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / Math.max(1, w * h)));
      const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
      if (el.width !== W || el.height !== H) { el.width = W; el.height = H; }
      // Offsets, not the box on screen: the phone preview scales the whole stage.
      const b = sum.current;
      if (b && t < VAULT.first) from = { y: (b.offsetTop + b.offsetHeight * 1.02) * k, wide: Math.min(b.offsetWidth, w * 0.5) * k };
      if (ctx && t < 0.04) { readyVault(W, H); last = performance.now(); }
      if (ctx) paintVault(ctx, W, H, t, gain, from);
      setN(landed(t));
      if (t >= VAULT.slam) setShut(true);
      // After a skip there is just time to read the total.
      if (!over && t >= (jump.current ? VAULT.slam + 1.4 : VAULT.done)) { over = true; done.current(); }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); stopAudio('bank.pour'); };
  }, [gain]);
  // The two numbers always add up to the same money.
  const part = n / VAULT.notes, moved = part === 1 ? gain : Math.round(gain * part * 100) / 100, bank = part === 1 ? after : before + moved;
  return (
    <div className={`vlt ${n > 0 ? 'on' : ''} ${shut ? 'shut' : ''}`} data-testid="vault-stage">
      <canvas ref={cv} className="finish-canvas" aria-hidden />
      <div className="vlt-sum" ref={sum}><div className="caps">You earned</div><b className="mono up"><Figures text={signedUsd(gain - moved)} /></b></div>
      <div className="vlt-bank"><div className="caps">Seasonal Bank</div><b className={`mono ${bank < 0 ? 'down' : ''}`} data-testid="vault-total"><Figures text={signedUsd(bank)} /></b><span className="mono up">{signedUsd(gain)} this match</span></div>
    </div>
  );
}
