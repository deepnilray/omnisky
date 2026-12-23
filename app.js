(function () {
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let report = [], running = false;
const link = (href, text) => '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + text + '</a>';
function tile(name, r) {
  const t = (cls, body) => '<div class="tile ' + cls + '"><h3>' + esc(name) + '</h3>' + body + '</div>';
  if (!r) return t('', '<p>checking…</p>');
  if (r.status === 'none') return t('', '<p>no match</p><small>' + esc(r.host) + '</small>');
  if (r.status === 'failed') return t('failed', '<p>did not answer</p><small>' + esc(r.note) + '</small>');
  if (r.status === 'skipped') return t('skipped', '<p>' + esc(r.note) + '</p>');
  const list = r.hits.slice(0, 3).map(h => '<p>' + esc(h.name) + '<br><small>' + esc(h.info) + '; ' + h.sep.toFixed(1) + '″' + (h.co ? '; ' + esc(h.co) : '') + '</small></p>').join('');
  const saved = /^saved copy/.test(r.host) ? '<small><b>' + esc(r.host) + '</b></small>' : '';
  return t('match', list + (r.hits.length > 3 ? '<small>+' + (r.hits.length - 3) + ' more</small>' : '') + saved);
}
function skyImage(pos) {
  const p = new URLSearchParams({ hips: 'CDS/P/DSS2/color', ra: pos.ra, dec: pos.dec, fov: '0.1', width: '300', height: '300', projection: 'TAN', format: 'jpg' });
  return '<div class="sky"><img loading="lazy" alt="Sky image around the position (DSS2)" src="https://alasky.cds.unistra.fr/hips-image-services/hips2fits?' + esc(p.toString()) + '" onerror="this.parentNode.remove()"></div>';
}
function links(pos, line, rad) {
  const at = pos.ra.toFixed(6) + ' ' + (pos.dec >= 0 ? '+' : '') + pos.dec.toFixed(6), q = encodeURIComponent(at);
  return '<div class="links"><button type="button" data-copy="' + esc(at) + '">Copy ' + esc(at) + '</button>' +
    link('https://simbad.cds.unistra.fr/simbad/sim-coo?Coord=' + q + '&Radius=' + rad + '&Radius.unit=arcsec', 'SIMBAD') +
    link('https://vizier.cds.unistra.fr/viz-bin/VizieR?-c=' + q + '&-c.rs=' + rad, 'VizieR') +
    link('https://aladin.cds.unistra.fr/AladinLite/?target=' + q + '&fov=0.1', 'Sky map') +
    link('https://www.wis-tns.org/search?ra=' + pos.ra.toFixed(6) + '&decl=' + pos.dec.toFixed(6) + '&radius=' + rad + '&coords_unit=arcsec', 'Check TNS') + share(line) + '</div>';
}
const share = line => '<button type="button" data-copy="' + esc(location.origin + location.pathname + '?q=' + encodeURIComponent(line)) + '">Copy link</button>';
const head = (title, co, note, pos) => '<div class="head"><div><p class="title">' + esc(title) + '</p>' + (co ? '<span class="badge">' + esc(co) + '</span>' : '') + note + '</div>' + (pos ? skyImage(pos) : '') + '</div>';
async function one(line, rad, card) {
  const rec = { input: line, radius_arcsec: rad, checked_utc: new Date().toISOString() };
  const fail = text => { rec.verdict = text; card.innerHTML = head(line, '', '<p class="verdict">' + esc(text) + '</p>'); report.push(rec); };
  let pos = CO.parsePosition(line), label = '', co = '', also = '';
  if (/^coU/i.test(line) && !pos) return fail('Provisional coU name not understood');
  if (!pos && /^[+-]?\d+([.:]\d+)?[ ,;:h]+[+-]?\d/.test(line)) return fail('This looks like a position but the format was not understood');
  if (!pos) {
    card.innerHTML = head(line, '', '<p class="verdict">looking up the name…</p>');
    let r;
    try { r = await CO.resolve(line); } catch (e) { return fail('Lookup failed: ' + e.message + '. This is not “no match” — try again.'); }
    if (!r) return fail('Not found by this name in SIMBAD, SsODNet or VSX (TNS not checked). Check the spelling, or enter a position.');
    const names = [...new Set(r.names || [])];
    if (names.length) { also = '<details><summary>' + names.length + ' other names</summary><small>' + names.map(esc).join('<br>') + '</small></details>'; rec.names = names.join('; '); }
    if (r.co) rec.co_id = r.co;
    if (r.asteroid) {
      const o = r.asteroid, num = (String(r.label).match(/^\((\d+)\)/) || [])[1];
      rec.verdict = 'Solar System object: ' + r.label + (o.type ? ' (' + o.type + ')' : '');
      card.innerHTML = head(r.label, r.co, '<p class="verdict">Known Solar System object' + (o.type ? ': ' + esc(o.type) : '') + '</p>') + also +
        '<div class="links">' + (num ? link('https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=' + num, 'Orbit (JPL)') : '') + share(line) + '</div>';
      report.push(rec);
      return;
    }
    pos = r.pos; co = r.co || '';
    const m = +(co.match(/^co(\d+)$/) || [])[1];
    label = (m >= 1 && m <= 110 && !/^M ?\d+$/i.test(r.label) ? 'M' + m + ' · ' : '') + r.label;
  }
  pos.site = $('site').value.trim() || '500';
  const res = CO.SOURCES.map(() => null);
  // only when every check answered, asteroids included
  const prov = () => res.every(Boolean) && CO.verdict(res, rad) === 'No match' ? CO.coU(pos.ra, pos.dec) : '';
  // the image is drawn once; only the verdict and tiles change as answers arrive
  card.innerHTML = head(label || line, co, '<span class="badge prov" hidden></span><p class="verdict"></p>', pos) + '<div class="tiles"></div>' + also + links(pos, line, rad);
  const draw = () => {
    card.querySelector('.verdict').textContent = res.every(Boolean) ? CO.verdict(res, rad) : 'checking…';
    const p = card.querySelector('.prov'); p.textContent = prov() ? 'provisional: ' + prov() : ''; p.hidden = !prov();
    card.querySelector('.tiles').innerHTML = CO.SOURCES.map(([name], i) => tile(name, res[i])).join('');
  };
  draw();
  await Promise.all(CO.SOURCES.map(async ([, fn], i) => { res[i] = await CO.checkSource(fn, pos, rad); draw(); }));
  rec.ra_deg = pos.ra; rec.dec_deg = pos.dec; rec.jd = pos.jd; rec.observatory = pos.site; rec.verdict = CO.verdict(res, rad);
  if (prov()) rec.co_id = prov();
  CO.SOURCES.forEach(([name], i) => {
    const r = res[i];
    rec[name] = r.status === 'match' ? r.hits.map(h => h.name + ' (' + h.sep.toFixed(1) + '")').join('; ') + ' [' + r.host + ']' : r.status === 'none' ? 'no match [' + r.host + ']' : r.status + ': ' + r.note;
  });
  report.push(rec);
}
async function run() {
  if (running) return;
  const lines = $('in').value.split('\n').map(s => s.trim()).filter(Boolean);
  if (!lines.length) { $('in').focus(); return; }
  if (lines.length > CO.MAXROWS) { $('msg').textContent = 'Limit is ' + CO.MAXROWS + ' lines; you have ' + lines.length + '.'; return; }
  running = true; $('go').disabled = true; $('csv').hidden = true; report = [];
  await ready;
  const rad = Number($('rad').value);
  history.replaceState(null, '', lines.length === 1 ? '?q=' + encodeURIComponent(lines[0]) : location.pathname);
  $('out').innerHTML = '';
  const cards = lines.map(l => { const c = document.createElement('article'); c.className = 'card'; c.innerHTML = head(l, '', '<p class="verdict">waiting</p>'); $('out').appendChild(c); return c; });
  $('msg').textContent = 'Checking…';
  let next = 0, done = 0;
  try {
    await Promise.all([0, 1].map(async () => {
      while (next < lines.length) {
        const i = next++;
        await one(lines[i], rad, cards[i]);
        $('msg').textContent = ++done + ' of ' + lines.length + ' done';
      }
    }));
  } finally { running = false; $('go').disabled = false; $('csv').hidden = !report.length; }
}
function download() {
  const keys = [...new Set(report.flatMap(Object.keys))];
  // prefix cells that a spreadsheet would read as a formula
  const q = v => { let s = String(v == null ? '' : v); if (/^[=+@\t\r]/.test(s) || /^-(?![\d.])/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const csv = [keys.map(q).join(','), ...report.map(r => keys.map(k => q(r[k])).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'omnisky-report.csv'; a.click();
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
const ready = fetch('registry.json').then(r => r.json()).then(CO.setRegistry).catch(() => { $('msg').textContent = 'The co list could not be loaded.'; });
$('form').onsubmit = e => { e.preventDefault(); run(); };
$('in').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); run(); } };
$('csv').onclick = download;
document.querySelector('.chips').onclick = e => { if (e.target.tagName === 'BUTTON' && !running) { $('in').value = e.target.textContent; run(); } };
$('out').onclick = async e => {
  const b = e.target.closest('[data-copy]');
  if (!b) return;
  const was = b.textContent;
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; } catch (x) { b.textContent = 'Could not copy'; }
  setTimeout(() => { b.textContent = was; }, 1500);
};
const q = new URLSearchParams(location.search).get('q');
if (q) { $('in').value = q; if (q.trim().split('\n').length === 1) run(); }
})();
