// Der eine Header der Spiele (Tennis, Ski): Marke, Navigation, Spielstand, Steuerung. Einbindung: header.css + header.js.
// Spielstand (.score) und Steuerungs-Anzeige (.badges) der Seite werden in den Header gehängt, es gibt keine zweite Leiste.
// Daten: Bridge per /api/stream (SSE), Android per window.__thingyHeader({name, battery}).
(() => {
  const here = location.pathname;
  const page = here.match(/\/(ski|skicross|fussball)\//)?.[1] ?? 'tennis';
  const root = page === 'tennis' ? '' : '../';
  const to = (id) => (id === page ? './' : id === 'tennis' ? root : `${root}${id}/`);
  const android = location.host === 'tennis.local';
  // ohne Bridge veröffentlicht (GitHub Pages: …/tennis/static/): relative Links zur Startseite, kein Gerätestatus
  const hosted = !android && /\/tennis\/static\//.test(here);
  const links = android ? [['tennis', '/index.html', '🎾 Tennis'], ['ski', '/ski/index.html', '⛷ Ski'], ['skicross', '/skicross/index.html', '🏁 Skicross'], ['fussball', '/fussball/index.html', '⚽ Fussball']]
    : hosted ? [['start', `${root}../../`, '🏠 Start'], ['tennis', to('tennis'), '🎾 Tennis'], ['ski', to('ski'), '⛷ Ski'], ['skicross', to('skicross'), '🏁 Skicross'], ['fussball', to('fussball'), '⚽ Fussball']]
      : [['sensors', '/', '📈 Sensoren'], ['tennis', '/tennis/', '🎾 Tennis'], ['ski', '/ski/', '⛷ Ski'], ['skicross', '/tennis/skicross/', '🏁 Skicross'], ['fussball', '/tennis/fussball/', '⚽ Fussball']];
  const nav = links.map(([id, href, label]) => `<a href="${href}"${id === 'start' ? ' target="_top"' : ''}${id === page ? ' class="on" aria-current="page"' : ''} aria-label="${label.replace(/^\S+ /, '')}">${label.replace(/ (.*)/, '<span> $1</span>')}</a>`).join('');
  const bar = document.createElement('header');
  bar.id = 'thingy-header';
  bar.classList.toggle('hosted', hosted);
  bar.innerHTML = `<div class="left"><a class="brand" href="${android ? '#' : links[0][1]}"${hosted ? ' target="_top"' : ''}><img class="logo" src="${root}disroop.png" alt="Disroop"><span class="name">Playground</span></a>`
    + `<nav aria-label="Bereiche">${nav}</nav></div>`
    + '<div class="mid"></div>'
    + '<div class="st"><span class="pill link" title="Sensor: keine Daten"><i class="dot"></i></span><span class="pill bat" title="Akku">🔋 –</span>'
    + '<button type="button" class="full" hidden></button><button type="button" class="tomenu">☰ <span>Menü</span></button></div>';
  const q = (c) => bar.querySelector('.' + c);
  const mount = () => {
    document.body.classList.add('has-thingy-header');
    document.body.prepend(bar);
    const top = document.querySelector('#hud .top');
    const score = top?.querySelector('.score');
    const badges = top?.querySelector('.badges');
    if (score) q('mid').append(score);
    if (badges) q('st').prepend(badges);
    top?.remove();
    // während des Spiels: Menüknopf, auf dem Handy Spielstand statt Navigation
    const menu = document.getElementById('menu');
    const sync = () => bar.classList.toggle('playing', !!menu?.hidden);
    if (menu) new MutationObserver(sync).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
    sync();
    q('tomenu').onclick = (e) => {
      e.currentTarget.blur();
      for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { key: 'Escape' }));
    };
  };
  // Vollbild: Knopf und Taste F, auf Touchgeräten automatisch beim Start. Läuft das Spiel in der Konsole
  // der Startseite, ist deren Dokument im Vollbild, nicht dieses. Die App ist immer bildschirmfüllend, iPhones können es nicht.
  const canFull = !android && document.fullscreenEnabled;
  let outer = null;
  try { if (window.parent !== window) outer = window.parent.document; } catch { /* fremde Seite */ }
  const fullDoc = () => [outer, document].find((d) => d?.fullscreenElement);
  const enterFull = () => document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  const toggleFull = () => { const d = fullDoc(); if (d) d.exitFullscreen().catch(() => {}); else enterFull(); };
  const mountFull = () => {
    const b = q('full');
    b.hidden = !canFull;
    if (!canFull) return;
    const sync = () => {
      const on = !!fullDoc();
      b.classList.toggle('on', on);
      b.title = on ? 'Vollbild beenden (F)' : 'Vollbild (F)';
      b.setAttribute('aria-label', on ? 'Vollbild beenden' : 'Vollbild');
    };
    b.onclick = () => { b.blur(); toggleFull(); };
    document.addEventListener('fullscreenchange', sync);
    addEventListener('resize', sync);
    addEventListener('keydown', (e) => {
      if (e.key.toLowerCase() !== 'f' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input,textarea,select')) return;
      toggleFull();
    });
    if (matchMedia('(pointer: coarse)').matches) document.getElementById('m-start')?.addEventListener('click', () => { if (!fullDoc()) enterFull(); });
    sync();
  };
  const mountAll = () => { mount(); mountFull(); };
  if (document.body) mountAll(); else addEventListener('DOMContentLoaded', mountAll);

  const setBattery = (pct) => {
    if (pct === undefined || pct === null) return;
    q('bat').textContent = '🔋 ' + pct + ' %';
    q('bat').classList.add('known');
    q('bat').classList.toggle('low', pct <= 15);
  };
  let device = '';
  let state = 'keine Daten';
  const title = () => { q('link').title = `Sensor: ${[state, device].filter(Boolean).join(' · ')}`; };
  const setLink = (on, text) => { bar.classList.toggle('on', !!on); state = text || (on ? 'verbunden' : 'keine Daten'); title(); };

  const prevLink = window.__thingyLink;
  window.__thingyLink = (source, text) => { setLink(!!source, text); if (typeof prevLink === 'function') prevLink(source, text); };
  window.__thingyHeader = (s) => {
    if (s.name !== undefined) { device = s.name || ''; title(); }
    setBattery(s.battery);
  };

  if (android || hosted || typeof EventSource === 'undefined') return;
  const es = new EventSource('/api/stream');
  es.addEventListener('telemetry', (e) => {
    let s; try { s = JSON.parse(e.data); } catch { return; }
    const d = s.device || {};
    device = [d.name, d.address, typeof d.rssi === 'number' ? `${d.rssi} dBm` : ''].filter(Boolean).join(' · ');
    setLink(s.connected, s.connected && d.source === 'sim' ? 'Simulator' : '');
    setBattery(d.battery_pct);
  });
  es.addEventListener('error', () => setLink(false));
})();
