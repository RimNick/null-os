/** Small line icons in the current text colour, so they follow the theme (emoji do not). */
const PATHS = {
  lock: 'M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3.5 7h9v6.5h-9z',
  trophy: 'M5 2.5h6v4a3 3 0 0 1-6 0zM5 3.5H2.5V5A2.5 2.5 0 0 0 5 7.5M11 3.5h2.5V5A2.5 2.5 0 0 1 11 7.5M8 9.5V12M5 13.5h6M6.5 12h3v1.5h-3z',
  keys: 'M1.5 4h13v8h-13zM4 6.5h.01M6.7 6.5h.01M9.3 6.5h.01M12 6.5h.01M5 9.5h6',
  menu: 'M2.5 4.5h11M2.5 8h11M2.5 11.5h11',
  user: 'M8 8.2a2.9 2.9 0 1 0 0-5.8 2.9 2.9 0 0 0 0 5.8M2.6 13.8c.5-2.6 2.6-4 5.4-4s4.9 1.4 5.4 4',
  collection: 'M2.5 3h4v10h-4zM8 4.2l3.8-1.1 2 9-3.8 1.1zM4.5 5.5v2',
  chest: 'M2.5 7.5h11v5.5h-11zM2.5 7.5V6a2.5 2.5 0 0 1 2.5-2.5h6A2.5 2.5 0 0 1 13.5 6v1.5M7 6.5h2v3H7z',
  gear: 'M8 10.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6l1.4 1.4M11 11l1.4 1.4M12.4 3.6 11 5M5 11l-1.4 1.4',
  swords: 'M2.5 2.5l8 8M13.5 2.5l-8 8M9 12l3-3M12.2 12.2l1.3 1.3M7 12 4 9M3.8 12.2l-1.3 1.3',
  target: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12M8 10.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
  chart: 'M2.5 13.5v-11M2.5 13.5h11M5 10.5l2.5-3 2 1.8 3.5-5',
  plus: 'M8 3v10M3 8h10',
  crown: 'M2.5 12.5l-.6-7L5 8l3-5 3 5 3.1-2.5-.6 7zM2.5 14h11',
  undo: 'M6 3 2.8 6.2 6 9.4M3 6.2h6.4a3.6 3.6 0 0 1 0 7.2H6',
  redo: 'M10 3l3.2 3.2L10 9.4M13 6.2H6.6a3.6 3.6 0 0 0 0 7.2H10',
  dice: 'M3 3h10v10H3zM5.8 5.8h.01M10.2 5.8h.01M8 8h.01M5.8 10.2h.01M10.2 10.2h.01',
  chevron: 'M6 3l5 5-5 5',
  check: 'M3 8.5l3.2 3.2L13 5',
  edit: 'M3 13l.7-3L10.5 3.2l2.3 2.3L6 12.3zM9 4.7 11.3 7',
} as const;

export function Icon({ name, size = 16 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}
