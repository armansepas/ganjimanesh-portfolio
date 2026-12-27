// Stroke drawings for the atlas and EEG controls. The enclosing button or link
// names the action; the SVG never gets a second screen reader announcement.
const paths = {
  reset: 'M4 5v5h5M4.2 9.8a8 8 0 1 1 .8 6',
  close: 'm6 6 12 12M6 18 18 6',
  chevron: 'm9 6 6 6-6 6',
  back: 'M3 12h17m-7-7 7 7-7 7',
  link: 'm9 15 6-6M7 12l-2 2a3.54 3.54 0 0 0 5 5l3-3M11 8l3-3a3.54 3.54 0 0 1 5 5l-2 2',
  board: 'M5 3h14q3 0 3 3v9q0 2-3 2H5q-3 0-3-2V6q0-3 3-3ZM12 17v4m-5 0h10M6 12l4-4 3 3 5-5',
  portrait:
    'M7 21v-4c0-2-3-3.5-3-7a7.5 7.5 0 0 1 15-1l2 4-2.5.5v3A1.5 1.5 0 0 1 17 18h-3v3M15.5 10h.4',
  inside:
    'M12 3c-3-2-6 1-6 4-3 .5-4 5-2 7-1 4 2 6 5 5 2 3 5 2 6 0 3 1 6-2 5-5 2-2 1-6-2-7 0-3-3-6-6-4Zm0 0v17M6 7q4 1 2 5m-4 2q5-1 5 2m7-8v8m-2-5h4',
  print:
    'M7 8V3h10v5M7 17H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-3M7 14h10v7H7zm10-3h.5',
  play: 'M7 4.5v15L20 12Z',
  pause: 'M8 5v14m8-14v14',
  done: 'm4 12 5 5L20 6',
};
export function icon(name: keyof typeof paths, size = 19) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}

export function iconButton(name: keyof typeof paths, label: string, attributes: string) {
  return `<button type="button" ${attributes} aria-label="${label}" data-tip="${label}">${icon(name)}</button>`;
}
