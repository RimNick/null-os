import heavy from '@fontsource/big-shoulders-display/files/big-shoulders-display-latin-900-normal.woff2?url';
import bold from '@fontsource/big-shoulders-display/files/big-shoulders-display-latin-700-normal.woff2?url';
import text from '@fontsource/barlow/files/barlow-latin-500-normal.woff2?url';

const inline = async (url: string) => {
  const blob = await (await fetch(url)).blob();
  return new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.onerror = () => fail(r.error); r.readAsDataURL(blob); });
};

/** A picture made from an SVG cannot reach the page's fonts, so the saved card carries its own. */
export async function cardFonts(): Promise<string> {
  const [h, b, t] = await Promise.all([heavy, bold, text].map(inline));
  return `@font-face { font-family: 'NULL Display'; font-weight: 700 900; size-adjust: 116%; src: url(${h}); }
@font-face { font-family: 'NULL Display'; font-weight: 400 650; size-adjust: 116%; src: url(${b}); }
@font-face { font-family: 'Barlow'; font-weight: 500; src: url(${t}); }`;
}
