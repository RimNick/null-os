import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CityScene } from '../src/client/components/lobbyArt';

const css = (f: string) => readFileSync(new URL(`../src/client/${f}`, import.meta.url), 'utf8');

/** 0.3.57: one blinking light in the city made every frame blur the whole skyline again (docs/ANIMATION_SPEC.md, "Keeping it smooth"). */
describe('the city picture stays still', () => {
  it('has no moving part and no class a style could move', () => {
    const svg = renderToStaticMarkup(createElement(CityScene));
    expect(svg).not.toMatch(/<animate|animation/);
    // The picture itself has no class at all; only the box around it does (art/Pixelated.tsx).
    expect(svg.slice(svg.indexOf('<svg'))).not.toMatch(/class=/);
    expect(css('art/pixelated.css')).not.toMatch(/animation|transition/);
    expect(css('styles/play.css')).not.toMatch(/\.arena[^{]*\{[^}]*animation/);
  });

  it('has its moving lights on a layer of their own', () => {
    expect(css('home/home.css')).toMatch(/\.city-life \{[^}]*will-change: transform/);
  });
});
