(function () {
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let report = [], running = false, stopped = false;
const link = (href, text) => '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + text + '</a>';
// the archive's own page for one match
function origin(name, h) {
  const e = encodeURIComponent, n = String(h.name);
  const viz = (table, col, v) => CO.web('vizier') + '/viz-bin/VizieR-4?-source=' + e(table) + '&-out.all&' + col + '=' + e(v);
  const jpl = 'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=';
  switch (name) {
    case 'SIMBAD': return CO.web('simbad') + '/simbad/sim-id?Ident=' + e(n);
    case 'VSX variables': return 'https://vsx.aavso.org/index.php?view=results.get&ident=' + e(n);
    case 'Gaia DR3': return viz('I/355/gaiadr3', 'Source', n.replace('Gaia DR3 ', ''));
    case 'Asteroids (SkyBoT)': { const m = n.match(/^\((\d+)\)/); return jpl + e(m ? m[1] : n); }
    case 'TNS transients': return 'https://www.wis-tns.org/object/' + e(n.trim().split(/\s+/).pop());
    case 'ATLAS variables': return viz('J/AJ/156/241/table4', 'ATOID', n.replace('ATO ', ''));
    case 'ZTF variables': return viz('J/ApJS/249/18/table2', 'ID', n);
    case 'ZTF alerts (ALeRCE)': return 'https://alerce.online/object/' + e(n);
    case 'NED': return 'https://ned.ipac.caltech.edu/byname?objname=' + e(n);
    case 'Exoplanet Archive': return 'https://exoplanetarchive.ipac.caltech.edu/overview/' + e(n);
    case 'Gaia DR4': return 'https://gea.esac.esa.int/tap-server/tap/sync?REQUEST=doQuery&LANG=ADQL&FORMAT=votable_plain&QUERY=' + e('SELECT * FROM gaiadr4.gaia_source WHERE source_id=' + n.replace('Gaia DR4 ', ''));
    case 'Pan-STARRS DR2': return viz('II/389/ps1_dr2', 'objID', n.replace('PS1 ', ''));
    case 'AllWISE': return viz('II/328/allwise', 'AllWISE', n.replace('AllWISE ', ''));
    case 'TESS Input Catalog': return viz('IV/39/tic82', 'TIC', n.replace('TIC ', ''));
    case 'ASAS-SN variables': return viz('II/366/catv2021', 'ASASSN-V', n.replace('ASASSN-V ', ''));
    case '2MASS': return viz('II/246/out', '2MASS', n.replace('2MASS ', ''));
    case 'GALEX ultraviolet': return viz('II/335/galex_ais', 'Name', n);
    case 'NVSS radio': return viz('VIII/65/nvss', 'NVSS', n.replace('NVSS ', ''));
    case 'ROSAT X-ray': return viz('J/A+A/588/A103/cat2rxs', '2RXS', n);
    case 'eROSITA X-ray': return viz('J/A+A/682/A34/erass1-m', 'IAUName', n);
    case 'Chandra X-ray': return viz('IX/70/csc21mas', '2CXO', n);
    case 'XMM-Newton X-ray': return viz('IX/69/xmm4d13s', '4XMM', n.replace('4XMM ', ''));
    case 'SDSS DR16': return viz('V/154/sdss16', 'SDSS16', n);
    case 'Spitzer': return viz('II/368/sstsl2', 'Name', n);
    case 'Herschel 70 µm': return viz('VIII/106/hppsc070', 'Name', n);
    case 'LAMOST spectra': return viz('V/164/dr5', 'ObsID', n.replace('LAMOST ', ''));
  }
  return '';
}
// the archive's own page for this position, so a row can be opened even with no match
function site(name, pos, rad) {
  const e = encodeURIComponent, at = pos.ra.toFixed(6) + ' ' + (pos.dec >= 0 ? '+' : '') + pos.dec.toFixed(6);
  const viz = table => CO.web('vizier') + '/viz-bin/VizieR-4?-source=' + e(table) + '&-out.all&-c=' + e(at) + '&-c.rs=' + rad;
  const tables = { 'VSX variables': 'B/vsx/vsx', 'Gaia DR3': 'I/355/gaiadr3', 'ATLAS variables': 'J/AJ/156/241/table4', 'ZTF variables': 'J/ApJS/249/18/table2', 'Pan-STARRS DR2': 'II/389/ps1_dr2', 'AllWISE': 'II/328/allwise', 'TESS Input Catalog': 'IV/39/tic82', 'ASAS-SN variables': 'II/366/catv2021', '2MASS': 'II/246/out', 'GALEX ultraviolet': 'II/335/galex_ais', 'NVSS radio': 'VIII/65/nvss', 'ROSAT X-ray': 'J/A+A/588/A103/cat2rxs', 'eROSITA X-ray': 'J/A+A/682/A34/erass1-m', 'Chandra X-ray': 'IX/70/csc21mas', 'XMM-Newton X-ray': 'IX/69/xmm4d13s', 'SDSS DR16': 'V/154/sdss16', 'Spitzer': 'II/368/sstsl2', 'LAMOST spectra': 'V/164/dr5', 'Herschel 70 µm': 'VIII/106/hppsc070', 'SUMSS radio': 'VIII/81B/sumss212' };
  if (tables[name]) return viz(tables[name]);
  switch (name) {
    case 'SIMBAD': return CO.web('simbad') + '/simbad/sim-coo?Coord=' + e(at) + '&Radius=' + rad + '&Radius.unit=arcsec';
    case 'Asteroids (SkyBoT)': return 'https://ssp.imcce.fr/webservices/skybot/';
    case 'TNS transients': return 'https://www.wis-tns.org/search?ra=' + pos.ra.toFixed(6) + '&decl=' + pos.dec.toFixed(6) + '&radius=' + rad + '&coords_unit=arcsec';
    case 'ZTF alerts (ALeRCE)': return 'https://alerce.online/';
    case 'NED': return 'https://ned.ipac.caltech.edu/';
    case 'Exoplanet Archive': return 'https://exoplanetarchive.ipac.caltech.edu/';
    case 'Gaia DR4': return 'https://gea.esac.esa.int/archive/';
  }
  return '';
}
function tile(name, r, pos, rad) {
  const t = (cls, body, host) => '<tr class="' + cls + '"><th scope="row">' + esc(name) + (site(name, pos, rad) && !(name === 'SIMBAD' && r && r.status === 'failed') ? '<small class="open">' + link(site(name, pos, rad), 'Open ↗') + '</small>' : '') + '</th><td>' + body + (host ? '<small class="host">' + esc(host) + '</small>' : '') + '</td></tr>';
  if (!r) return t('', 'checking…');
  if (r.status === 'none') return t('', 'no match ', r.host);
  if (r.status === 'failed') return t('failed', 'did not answer<br><small>' + esc(r.note) + '</small>');
  if (r.status === 'skipped') return t('skipped', esc(r.note));
  const list = r.hits.slice(0, 3).map(h => '<p>' + (origin(name, h) ? link(origin(name, h), esc(h.name) + ' ↗') : esc(h.name)) + ' <small>' + (h.info ? esc(h.info) + '; ' : '') + h.sep.toFixed(1) + '″' + (h.co ? '; ' + esc(h.co) : '') + '</small></p>').join('');
  return t('match', list + (r.hits.length > 3 ? '<small>+' + (r.hits.length - 3) + ' more </small>' : ''), r.host);
}
function skyImage(pos) {
  const p = new URLSearchParams({ hips: 'CDS/P/DSS2/color', ra: pos.ra, dec: pos.dec, fov: '0.1', width: '300', height: '300', projection: 'TAN', format: 'jpg' });
  return '<div class="sky"><img loading="lazy" alt="Sky image around the position (DSS2)" src="https://alasky.cds.unistra.fr/hips-image-services/hips2fits?' + esc(p.toString()) + '" onerror="this.parentNode.remove()"></div>';
}
function links(pos, line, rad) {
  const at = pos.ra.toFixed(6) + ' ' + (pos.dec >= 0 ? '+' : '') + pos.dec.toFixed(6), q = encodeURIComponent(at);
  return '<div class="links"><button type="button" data-copy="' + esc(at) + '">Copy ' + esc(at) + '</button>' +
    link(CO.web('simbad') + '/simbad/sim-coo?Coord=' + q + '&Radius=' + rad + '&Radius.unit=arcsec', 'SIMBAD') +
    link(CO.web('vizier') + '/viz-bin/VizieR?-c=' + q + '&-c.rs=' + rad, 'VizieR') +
    link('https://aladin.cds.unistra.fr/AladinLite/?target=' + q + '&fov=0.1', 'Sky map') +
    link('https://www.wis-tns.org/search?ra=' + pos.ra.toFixed(6) + '&decl=' + pos.dec.toFixed(6) + '&radius=' + rad + '&coords_unit=arcsec', 'Check TNS') +
    link('https://irsa.ipac.caltech.edu/cgi-bin/ZTF/nph_light_curves?POS=CIRCLE+' + pos.ra.toFixed(6) + '+' + pos.dec.toFixed(6) + '+0.0014&FORMAT=csv', 'ZTF light-curve data') +
    link('https://fallingstar-data.com/forcedphot/', 'ATLAS photometry (login)') + share(line) + '</div>';
}
const share = line => '<button type="button" data-copy="' + esc(location.origin + location.pathname + '?q=' + encodeURIComponent(line)) + '">Copy link</button>';
const head = (title, co, note, pos) => '<div class="head"><div><h2>' + esc(String(title).replace(/(^|· )(V\*|\*|NAME) +/, '$1')) + '</h2>' + (co ? '<span class="co">' + esc(co) + '</span>' : '') + note + '</div>' + (pos ? skyImage(pos) : '') + '</div>';
// one line at the top while SIMBAD, the main source, is not answering; cleared when it answers again
function simbadState(r) {
  if (!r || r.status === 'skipped' || r.status === 'off') return;
  $('down').hidden = r.status !== 'failed' || /saved copy/.test(r.host || '');
}
const meant = line => { const s = window.NAMES ? NAMES.suggest(line) : []; return s.length ? '<p>Did you mean ' + s.map(n => '<button type="button" class="meant">' + esc(n) + '</button>').join(' ') + '</p>' : ''; };
// which archives to ask; the ones switched off are remembered, so archives added later start switched on
const offList = () => { try { return JSON.parse(localStorage.getItem('omnisky-off')) || []; } catch (e) { return []; } };
const boxes = () => [...$('boxes').querySelectorAll('input')];
function countPicked() {
  const b = boxes();
  $('pick').querySelector('summary').textContent = 'Archives to check (' + b.filter(x => x.checked).length + ' of ' + b.length + ')';
}
function savePicked() {
  try { localStorage.setItem('omnisky-off', JSON.stringify(boxes().filter(x => !x.checked).map(x => x.value))); } catch (e) {}
  countPicked();
}
{
  const off = offList();
  $('boxes').innerHTML = CO.SOURCES.map(([name, , id]) => '<label class="box"><input type="checkbox" value="' + id + '"' + (off.includes(id) ? '' : ' checked') + '>' + esc(name) + '</label>').join('');
  $('boxes').onchange = savePicked;
  $('pick').onclick = e => { const set = e.target.dataset && e.target.dataset.set; if (!set) return; boxes().forEach((x, i) => { x.checked = set === 'all' || (set === 'main' && i < 5); }); savePicked(); };
  countPicked();
}
async function one(line, rad, card, idx) {
  const rec = { input: line, radius_arcsec: rad, checked_utc: new Date().toISOString() };
  const fail = (text, extra) => { rec.verdict = text; const q = encodeURIComponent(line); card.innerHTML = head(line, '', '<p class="verdict">' + esc(text) + '</p>') + (extra || '') +
    '<div class="links">' + link(CO.web('simbad') + '/simbad/sim-id?Ident=' + q, /SIMBAD did not answer/.test(text) ? 'SIMBAD (not answering now) ↗' : 'SIMBAD ↗') + link('https://ned.ipac.caltech.edu/byname?objname=' + q, 'NED ↗') + link('https://vsx.aavso.org/index.php?view=results.get&ident=' + q, 'VSX ↗') + '</div>'; report[idx] = rec; };
  let pos = CO.parsePosition(line), label = '', co = '', also = '';
  const named = !pos;
  if (/^coU/i.test(line) && !pos) return fail('Provisional coU name not understood');
  if (!pos && /^[+-]?\d+([.:]\d+)?[ ,;:h]+[+-]?\d/.test(line)) return fail(/\d{4}-\d\d-\d\d|JD/i.test(line)
    ? 'The date or time was not understood. Use YYYY-MM-DD HH:MM in UT, or JD, and check that the day exists'
    : 'This looks like a position but was not understood. RA must be 0 to 360 degrees (or 0 to 24 h) and Dec -90 to +90');
  if (!pos) {
    card.innerHTML = head(line, '', '<p class="verdict">looking up the name…</p>');
    let r;
    try { r = await CO.resolve(line); } catch (e) { if (/SIMBAD/.test(e.message)) simbadState({ status: 'failed' }); return fail('Lookup failed: ' + e.message + '. This is not “no match” — try again.', meant(line)); }
    if (!r) return fail('Not found by this name in the built-in list, SIMBAD, NED, SsODNet or VSX (TNS not checked). Check the spelling, or enter a position.', meant(line));
    const names = [...new Set(r.names || [])];
    if (names.length) { also = '<details><summary>' + names.length + ' other names</summary><small>' + names.map(esc).join('<br>') + '</small></details>'; rec.names = names.join('; '); }
    if (r.co) rec.co_id = r.co;
    if (r.asteroid) {
      const o = r.asteroid, num = (String(r.label).match(/^\((\d+)\)/) || [])[1];
      rec.verdict = 'Solar System object: ' + r.label + (o.type ? ' (' + o.type + ')' : '');
      card.innerHTML = head(r.label, r.co, '<p class="verdict">Known Solar System object' + (o.type ? ': ' + esc(o.type) : '') + '</p>') + also +
        '<div class="links">' + link(origin('Asteroids (SkyBoT)', { name: num ? '(' + num + ')' : r.label }), 'Orbit (JPL)') + share(line) + '</div>';
      report[idx] = rec;
      return;
    }
    pos = r.pos; co = r.co || '';
    const m = +(co.match(/^co(\d+)$/) || [])[1];
    const nm = String(r.label).replace(/\s+/g, ' ').trim();     // SIMBAD pads names: 'M  31'
    label = (m >= 1 && m <= 110 && !/^M ?\d+$/i.test(nm) ? 'M' + m + ' · ' : '') + nm;
  }
  pos.site = $('site').value.trim() || '500';
  const on = boxes().map(x => x.checked);
  const res = on.map(v => v ? null : { status: 'off' });
  // only when every check answered, asteroids included
  const prov = () => res.every(Boolean) && CO.verdict(res, rad, { named }) === 'No match' ? CO.coU(pos.ra, pos.dec) : '';
  // the image is drawn once; only the verdict and tiles change as answers arrive
  card.innerHTML = head(label || line, co, '<span class="co prov" hidden></span><p class="verdict"></p>', pos) + '<table class="tiles"><tbody></tbody></table>' + also + links(pos, line, rad);
  const draw = () => {
    card.querySelector('.verdict').textContent = res.every(Boolean) ? CO.verdict(res, rad, { named }) : 'checking…';
    const p = card.querySelector('.prov'); p.textContent = prov() ? 'provisional: ' + prov() : ''; p.hidden = !prov();
    const more = on.indexOf(true, 5);
    card.querySelector('.tiles tbody').innerHTML = CO.SOURCES.map(([name], i) => on[i] ? (i === more ? '<tr class="group"><th colspan="2">More archives</th></tr>' : '') + tile(name, res[i], pos, rad) : '').join('');
  };
  draw();
  await Promise.all(CO.SOURCES.map(async ([, fn, id], i) => { if (!on[i]) return; res[i] = await CO.checkSource(fn, pos, rad, id); if (i === 0) simbadState(res[0]); draw(); }));
  rec.ra_deg = pos.ra; rec.dec_deg = pos.dec; rec.jd = pos.jd; rec.observatory = pos.site; rec.verdict = CO.verdict(res, rad, { named });
  if (prov()) rec.co_id = prov();
  CO.SOURCES.forEach(([name], i) => {
    if (!on[i]) return;
    const r = res[i];
    rec[name] = r.status === 'match' ? r.hits.map(h => h.name + ' (' + h.sep.toFixed(1) + '")').join('; ') + ' [' + r.host + ']' : r.status === 'none' ? 'no match [' + r.host + ']' : r.status + ': ' + r.note;
  });
  report[idx] = rec;
}
async function run() {
  if (running) return;
  const lines = $('in').value.split('\n').map(s => s.trim()).filter(Boolean);
  if (!lines.length) { $('in').focus(); return; }
  if (!boxes().some(x => x.checked)) { $('pick').open = true; $('msg').textContent = 'Choose at least one archive.'; return; }
  if (lines.length > CO.MAXROWS) { $('msg').textContent = 'Limit is ' + CO.MAXROWS + ' lines; you have ' + lines.length + '.'; return; }
  const site = $('site').value.trim().toUpperCase() || '500';
  if (!/^[A-Z0-9]{3}$/.test(site)) { $('msg').textContent = 'The observatory code must be three letters or digits, for example 500.'; return; }
  $('site').value = site;
  running = true; stopped = false; CO.resume(); $('down').hidden = true; $('stop').hidden = lines.length < 2; $('summary').innerHTML = ''; $('go').disabled = true; $('csv').hidden = true; report = [];
  await ready;
  const rad = Number($('rad').value);
  history.replaceState(null, '', lines.length === 1 ? '?q=' + encodeURIComponent(lines[0]) : location.pathname);
  $('out').innerHTML = '';
  const cards = lines.map(l => { const c = document.createElement('article'); c.className = 'result'; c.innerHTML = head(l, '', '<p class="verdict">waiting</p>'); $('out').appendChild(c); return c; });
  cards.forEach((c, i) => { c.id = 'r' + (i + 1); });
  const summary = () => {
    if (lines.length < 2) return;
    $('summary').innerHTML = '<table><thead><tr><th>#</th><th>Input</th><th>Verdict</th></tr></thead><tbody>' + lines.map((l, i) => '<tr><td>' + (i + 1) + '</td><td><a href="#r' + (i + 1) + '">' + esc(l) + '</a></td><td>' + esc(report[i] ? report[i].verdict : stopped ? 'not run' : '…') + '</td></tr>').join('') + '</tbody></table>';
  };
  summary();
  $('msg').textContent = 'Checking…';
  $('msg').scrollIntoView({ behavior: 'smooth', block: 'start' });
  let next = 0, done = 0;
  try {
    await Promise.all([0, 1].map(async () => {
      while (next < lines.length && !stopped) {
        const i = next++;
        await one(lines[i], rad, cards[i], i);
        summary();
        $('msg').textContent = ++done + ' of ' + lines.length + ' done';
      }
    }));
  } finally { running = false; $('go').disabled = false; $('csv').hidden = !report.some(Boolean); $('stop').hidden = true; $('stop').disabled = false; }
  if (stopped) { cards.forEach((c, i) => { if (!report[i]) c.remove(); }); summary(); $('msg').textContent = 'Stopped: ' + done + ' of ' + lines.length + ' done'; }
}
function download() {
  const rows = report.filter(Boolean);
  const keys = [...new Set(rows.flatMap(Object.keys))];
  // prefix cells that a spreadsheet would read as a formula
  const q = v => { let s = String(v == null ? '' : v); if (/^[=+@\t\r]/.test(s) || /^-(?!\d*\.?\d+$)/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const csv = [keys.map(q).join(','), ...rows.map(r => keys.map(k => q(r[k])).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
  a.download = 'omnisky-report.csv'; a.click();
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
const ready = fetch('registry.json').then(r => r.json()).then(CO.setRegistry).catch(() => { $('msg').textContent = 'The co list could not be loaded.'; });
$('form').onsubmit = e => { e.preventDefault(); run(); };
$('in').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); run(); } };
$('csv').onclick = download;
$('stop').onclick = () => { stopped = true; CO.stop(); $('stop').disabled = true; $('msg').textContent = 'Stopping after the current lines…'; };
$('out').addEventListener('click', e => { if (e.target.classList.contains('meant') && !running) { $('in').value = e.target.textContent; run(); } });
document.querySelector('.examples').onclick = e => { if (e.target.tagName === 'BUTTON' && !running) { $('in').value = e.target.textContent; run(); } };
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
