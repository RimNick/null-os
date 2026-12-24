/**
 * Changes the text of an element that only holds text. `textContent = …` puts in a new node each time, and with the `:has()` rules on
 * the page that makes the browser check the style of the whole match screen again, on every frame of a rolling number (0.3.58).
 */
export function setText(el: Element, text: string) {
  const t = el.firstChild;
  if (t && t === el.lastChild && t.nodeType === 3) { if (t.nodeValue !== text) t.nodeValue = text; }
  else if (el.textContent !== text) el.textContent = text;
}
