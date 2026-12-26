/** Vollbild per Knopf und Taste F. In der Konsole der Startseite ist das äussere Dokument im Vollbild, nicht dieses. */
export function bindFullscreen(button: HTMLButtonElement, doc: Document = document): void {
  if (!doc.fullscreenEnabled) return;
  let outer: Document | null = null;
  try {
    if (window.parent !== window) outer = window.parent.document;
  } catch { /* fremde Seite */ }
  const active = (): Document | undefined => [outer, doc].find((d): d is Document => !!d?.fullscreenElement);
  const sync = (): void => { button.textContent = active() ? 'Vollbild beenden' : 'Vollbild'; };
  const toggle = (): void => {
    const full = active();
    (full ? full.exitFullscreen() : doc.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => {});
  };
  button.hidden = false;
  button.addEventListener('click', toggle);
  doc.addEventListener('fullscreenchange', sync);
  window.addEventListener('resize', sync);
  doc.addEventListener('keydown', (e) => {
    const typing = e.target instanceof Element && e.target.closest('input:not([type=checkbox]):not([type=range]), textarea, select');
    if (e.key.toLowerCase() === 'f' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !typing) toggle();
  });
  sync();
}
