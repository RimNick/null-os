/** A number in the display lettering, one character to a box, so every digit takes the same room and a counting number stands still (`.num-cells`). */
export const Figures = ({ text }: { text: string }) => (
  <span className="num-cells">{[...text].map((c, i) => <i key={i} className={c >= '0' && c <= '9' ? 'd' : c === ' ' ? 'gap' : ''}>{c}</i>)}</span>
);
