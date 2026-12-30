/// <reference types="vite/client" />
declare const __APP_VERSION__: string;

type NullPackSummary = {
  id: string; providerName: string; market: string; assets: number; tickSeconds: number; sessionMinutes: number; historyMinutes: number;
  sha256: string; bytes: number; licence: string; attribution: string; played: boolean;
};
type NullDataProgress = { stage: 'discover' | 'download' | 'verify' | 'parse' | 'build' | 'write' | 'done'; done: number; total: number; message?: string };
type NullDataBridge = {
  status(): Promise<{ packs: NullPackSummary[]; cacheBytes: number; rawBytes: number; busy: boolean; cacheDir: string }>;
  prepare(req: { maxAssets: number | null; date?: string; time?: string; offline?: boolean }): Promise<{ summary: NullPackSummary; discovered: number; excluded: Record<string, number>; chosenDate: boolean }>;
  cancel(): Promise<boolean>;
  load(id: string): Promise<Uint8Array>;
  reveal(id: string): Promise<{ startMs: number; openMs: number; endMs: number; dates: string[]; excluded: Record<string, number> }>;
  remove(id: string): Promise<boolean>;
  clearRaw(): Promise<boolean>;
  onProgress(cb: (p: NullDataProgress) => void): () => void;
};
type NullUpdateStatus = { state: 'idle' | 'downloading' | 'ready' | 'error'; version: string | null; progress: number | null; error: string | null };
type NullHostStatus = { running: boolean; port: number | null; addresses: string[]; sharing?: boolean; publicUrl?: string | null; progress?: number | null; error?: string | null };
interface Window {
  nullUpdate?: { status(): Promise<NullUpdateStatus>; restart(): Promise<boolean>; onStatus(cb: (s: NullUpdateStatus) => void): () => void };
  nullServer?: { status(): Promise<NullHostStatus>; start(opts: { port?: number; name?: string }): Promise<NullHostStatus>; stop(): Promise<NullHostStatus>; share?(): Promise<NullHostStatus>; unshare?(): Promise<NullHostStatus>; onStatus?(cb: (s: NullHostStatus) => void): () => void; openAdmin?(): Promise<boolean> };
  nullDesktop?: { platform: string; toggleFullscreen: () => Promise<void>; setFullscreen: (on: boolean) => Promise<void>; isFullscreen: () => Promise<boolean>; onFullscreen: (cb: (on: boolean) => void) => () => void; /** Older desktop builds lack it. */ quit?: () => Promise<boolean>; /** 0.3.65 */ services?: () => Promise<{ discord: boolean; crash: boolean }>; discordEnable?: (on: boolean) => Promise<void>; discordPlace?: (place: string) => void; crashEnable?: (on: boolean) => Promise<void>; crashError?: (e: { name: string; message: string; stack?: string }) => void };
  nullData?: NullDataBridge;
}
