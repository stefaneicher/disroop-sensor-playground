// Der eine Header der Spiele (Tennis, Ski): Marke, Navigation, Spielstand, Steuerung. Einbindung: header.css + header.js.
// Spielstand (.score) und Steuerungs-Anzeige (.badges) der Seite werden in den Header gehängt, es gibt keine zweite Leiste.
// Daten: Bridge per /api/stream (SSE), Android per window.__thingyHeader({name, battery}).
(() => {
  const here = location.pathname;
  const ski = /\/ski\//.test(here);
  const page = ski ? 'ski' : 'tennis';
  const root = ski ? '../' : '';
  const android = location.host === 'tennis.local';
  // ohne Bridge veröffentlicht (GitHub Pages: …/tennis/static/): relative Links zur Startseite, kein Gerätestatus
  const hosted = !android && /\/tennis\/static\//.test(here);
  const links = android ? [['tennis', '/index.html', '🎾 Tennis'], ['ski', '/ski/index.html', '⛷ Ski']]
    : hosted ? [['start', `${root}../../`, '🏠 Start'], ['tennis', root || './', '🎾 Tennis'], ['ski', ski ? './' : 'ski/', '⛷ Ski']]
      : [['sensors', '/', '📈 Sensoren'], ['tennis', '/tennis/', '🎾 Tennis'], ['ski', '/ski/', '⛷ Ski']];
  const nav = links.map(([id, href, label]) => `<a href="${href}"${id === page ? ' class="on" aria-current="page"' : ''}>${label}</a>`).join('');
  const bar = document.createElement('header');
  bar.id = 'thingy-header';
  bar.classList.toggle('hosted', hosted);
  bar.innerHTML = `<div class="left"><a class="brand" href="${android ? '#' : links[0][1]}"><img class="logo" src="${root}disroop.png" alt="Disroop"><span class="name">Playground</span></a>`
    + `<nav aria-label="Bereiche">${nav}</nav></div>`
    + '<div class="mid"></div>'
    + '<div class="st"><span class="pill link" title="Sensor: keine Daten"><i class="dot"></i></span><span class="pill bat" title="Akku">🔋 –</span>'
    + '<button type="button" class="tomenu">☰ <span>Menü</span></button></div>';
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
  if (document.body) mount(); else addEventListener('DOMContentLoaded', mount);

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
