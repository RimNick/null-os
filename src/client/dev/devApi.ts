import type { DevStatus, DevOrderRow, PlaceResult, Preview } from '../../node/devtrade/service';
import type { Limits, Venue } from '../../node/devtrade/guard';
import type { Kline } from '../../node/devtrade/binance';

/**
 * 0.3.22 Developer tab bridge (desktop/preload.cjs → main process). Only the desktop program has it, and the main
 * process refuses every call until a server-signed developer grant is stored. Keys go in through saveKeys and never come out.
 */
export type { DevStatus, DevOrderRow, Limits, Venue, Kline, Preview, PlaceResult };
export type DevOrder = { symbol: string; side: 'buy' | 'sell'; type: 'market' | 'limit'; quoteUsd?: number; quantity?: number; price?: number; source: 'manual' | 'autopilot'; model?: string; clientId?: string };
export type Msg = { ok: boolean; message: string };
export type DevBridge = {
  status(): Promise<DevStatus>;
  unlock(grant: string): Promise<boolean>;
  open(): Promise<DevStatus>;
  close(): Promise<boolean>;
  lock(): Promise<boolean>;
  saveKeys(venue: 'testnet' | 'live', apiKey: string, secret: string): Promise<Msg>;
  forgetKeys(venue: 'testnet' | 'live'): Promise<DevStatus>;
  setVenue(venue: Venue, phrase?: string): Promise<Msg>;
  setLimits(limits: Partial<Limits>): Promise<Limits>;
  setWatch(list: string[]): Promise<boolean>;
  /** 0.3.25: the n most traded USDT coins on the current market. */
  topCoins(n: number): Promise<string[]>;
  setKill(on: boolean): Promise<void>;
  setAutopilot(model: string, on: boolean, phrase?: string): Promise<Msg>;
  preview(order: DevOrder): Promise<Preview>;
  place(arg: { token?: string; order?: DevOrder }): Promise<PlaceResult>;
  cancel(id: string): Promise<boolean>;
  klines(symbol: string, interval: '1m' | '5m' | '15m'): Promise<Kline[]>;
  resetPaper(): Promise<boolean>;
  onUpdate(cb: (s: DevStatus) => void): () => void;
};

export const devBridge = (): DevBridge | null => (typeof window !== 'undefined' ? ((window as unknown as { nullDev?: DevBridge }).nullDev ?? null) : null);
export const LIVE_PHRASE = 'TRADE REAL MONEY';
