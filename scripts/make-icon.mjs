// Renders build/icon.png (512px) from the original NULL logo SVG. Usage: node scripts/make-icon.mjs public/assets/null-logo.svg build/icon.png
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';
const svg = readFileSync(process.argv[2], 'utf8');
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
const p = await b.newPage();
await p.setViewport({ width: 512, height: 512 });
await p.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', '<svg width="512" height="512" ')}</body></html>`);
await p.screenshot({ path: process.argv[3], omitBackground: true, clip: { x: 0, y: 0, width: 512, height: 512 } });
await b.close();
