import { beforeEach, describe, expect, it, vi } from 'vitest';
import { glideWay } from '../src/client/glide/glide';
import { NAV_ORDER } from '../src/client/screens/TopNav';
import { placeOf } from '../src/client/audio/music';
import { configureAudio, setAudioPlace } from '../src/client/audio/engine';
import { emitAudio, previewPlace, type AudioEvent } from '../src/client/audio/hooks';

describe('gliding between tabs', () => {
  it('moves the way the pressed button lies', () => {
    expect(glideWay(NAV_ORDER, 'play', 'season')).toBe('next');
    expect(glideWay(NAV_ORDER, 'settings', 'clans')).toBe('prev');
    expect(glideWay(NAV_ORDER, 'loot', 'loot')).toBeNull();
  });
  it('knows every tab once', () => { expect(new Set(NAV_ORDER).size).toBe(NAV_ORDER.length); expect(NAV_ORDER).toHaveLength(13); });
});

describe('separate volumes for menus and matches', () => {
  const heard: number[] = [];
  let clock = 0;
  const loudness = (e: AudioEvent) => { heard.length = 0; clock += 1000; emitAudio(e); return heard[0] ?? 0; };
  beforeEach(() => {
    vi.stubGlobal('Audio', class { volume = 1; preload = ''; cloneNode() { return new (globalThis.Audio as never as new () => object)(); } play() { heard.push(this.volume); return Promise.resolve(); } });
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    setAudioPlace('menu');
  });
  const set = (menus?: number, matches?: number) => configureAudio({ enabled: true, master: 0.8, wire: 0.5, music: false, menus, matches });

  it('sounds as before for a save without the new settings', () => {
    set();
    expect(loudness('ui.confirm')).toBeCloseTo(0.8);
    setAudioPlace('match'); expect(loudness('order.filled')).toBeCloseTo(0.8);
  });
  it('turns down one without the other', () => {
    set(0.25, 1);
    expect(loudness('ui.confirm')).toBeCloseTo(0.2);
    setAudioPlace('match'); expect(loudness('order.filled')).toBeCloseTo(0.8); expect(loudness('wire.headline')).toBeCloseTo(0.4);
    set(1, 0); expect(loudness('order.filled')).toBe(0);
  });
  it('previews a match sound at the match volume from the menus', () => {
    set(1, 0.5); heard.length = 0; clock += 1000; previewPlace('match');
    expect(heard).toEqual([0.4]);
  });
  it('counts the intro and the results as the match', () => { expect((['lobby', 'intro', 'match', 'results'] as const).map(placeOf)).toEqual(['menu', 'match', 'match', 'match']); });
});
