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

  it('does not give still pictures or panel frames a layer of their own', () => {
    // A canvas, or a cover over the moving chart, is blended by the graphics card on every frame (lost many frames in 0.3.67 and 0.3.68).
    const src = readFileSync('src/client/art/Pixelated.tsx', 'utf8');
    expect(src.slice(src.indexOf('return <div ref={box}'))).toMatch(/<img /);
    expect(src.slice(src.indexOf('return <div ref={box}'))).not.toMatch(/<canvas/);
    expect(css('styles/matchlook.css')).not.toMatch(/(m-center|order-entry|discover|standings|news-desk|m-bottom)[^{}]*::(after|before)/);
  });

  it('has its moving lights on a layer of their own', () => {
    expect(css('home/home.css')).toMatch(/\.city-life \{[^}]*will-change: transform/);
  });

  it('has one moving canvas over the city, in pixel blocks', () => {
    const lobby = readFileSync('src/client/screens/Lobby.tsx', 'utf8');
    expect(lobby).toMatch(/<CityLife still=\{calm\} air \/>/);
    // The specks get a canvas of their own only when the city stands still.
    expect(lobby).toMatch(/<Particles disabled=\{props\.reducedMotion \|\| !calm\}/);
    expect(css('home/home.css')).toMatch(/\.city-life \{ image-rendering: pixelated/);
  });
});
