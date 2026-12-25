// co — "is my object already known?"  Pure logic; no DOM.
(function (g) {
'use strict';
const HOSTS = {
  simbad: ['https://simbad.idia.ac.za/simbad/sim-tap/sync', 'https://simbad.cfa.harvard.edu/simbad/sim-tap/sync', 'https://simbad.cds.unistra.fr/simbad/sim-tap/sync'],
  vizier: ['https://vizier.cfa.harvard.edu', 'https://vizier.idia.ac.za', 'https://vizier.iucaa.in', 'https://vizier.nao.ac.jp', 'https://vizier.china-vo.org', 'https://vizier.cds.unistra.fr'],
  skybot: ['https://ssp.imcce.fr/webservices/skybot/api/conesearch.php'],
  alerce: ['https://api.alerce.online/ztf/v1/objects/'],
  tns: ['https://tns.alerce.online/search'],
  relay: ['https://co-numbers.deepnilray2006.workers.dev/relay'],
  quaero: ['https://api.ssodnet.imcce.fr/quaero/1/sso/']
};
const TIMEOUT = 15000, GAP = 400, MAXROWS = 200, HEDGE = 3000, COOL = 600000, LOCALWAIT = 8000;
const last = {}, queue = {}, down = {}, answered = {};
// the web pages to link to: the mirror that last answered, else the CfA mirror that CDS lists while Strasbourg is down
const web = svc => answered[svc] || (svc === 'simbad' ? 'https://simbad.cfa.harvard.edu' : 'https://vizier.cfa.harvard.edu');
// at most one request start per GAP ms for each service
function slot(svc) {
  queue[svc] = (queue[svc] || Promise.resolve()).then(async () => {
    const wait = (last[svc] || 0) + GAP - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    last[svc] = Date.now();
  });
  return queue[svc];
}
let halt = new AbortController();
const stop = () => halt.abort();
const resume = () => { halt = new AbortController(); };
async function get(url, opts, ms) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms || TIMEOUT), cut = () => c.abort(), sig = halt.signal;
  if (sig.aborted) { clearTimeout(t); const e = new Error('stopped'); e.refused = true; throw e; }
  sig.addEventListener('abort', cut, { once: true });
  try {
    const r = await fetch(url, Object.assign({ signal: c.signal }, opts));
    if (r.status === 429 || r.status === 403) { const e = new Error('refused (' + r.status + ')'); e.refused = true; throw e; }
    if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
    if (r.status === 204) return '';
    return (await r.text()) || '\n';        // only 204 means "nothing there"; an empty 200 is a fault
  } catch (e) {
    if (sig.aborted) { const s = new Error('stopped'); s.refused = true; throw s; }
    throw e;
  } finally { clearTimeout(t); sig.removeEventListener('abort', cut); }
}
// SIMBAD mirrors often hang: start the next one after HEDGE ms of silence (or at once on an error) and take the first answer
function hedged(svc, fn, hosts) {
  return new Promise((ok, no) => {
    let i = 0, live = 0, done = false, timer;
    const errors = [];
    const next = () => {
      clearTimeout(timer);
      if (done || i >= hosts.length) return;
      const host = hosts[i++];
      live++;
      if (i < hosts.length) timer = setTimeout(next, HEDGE);
      slot(svc).then(() => fn(host)).then(data => {
        if (done) return;
        done = true; clearTimeout(timer); delete down[host]; answered[svc] = new URL(host).origin; ok({ data, host: new URL(host).host });
      }, e => {
        live--;
        if (done) return;
        errors.push(new URL(host).host + ': ' + (e.name === 'AbortError' ? 'timed out' : e.message));
        if (e.refused) i = hosts.length;             // a refusal stops mirror hopping
        else if (e.status !== 404 && e.status !== 400) down[host] = Date.now() + COOL;
        if (i < hosts.length) next();
        else if (!live) { done = true; clearTimeout(timer); no(new Error(errors.join('; '))); }
      });
    };
    next();
  });
}
// try each host in turn, skipping ones that failed in the last 10 minutes.
// A refusal (rate limit / block) stops: we do not hop mirrors to dodge it.
async function failover(svc, fn) {
  const errors = [];
  let hosts = HOSTS[svc].filter(h => !(down[h] > Date.now()));
  // every mirror failed recently: try one, not all, so a full outage costs one timeout per query, not three
  if (!hosts.length) hosts = HOSTS[svc].slice(-1);
  if (svc === 'simbad') {                            // the mirror that last answered goes first
    const best = h => answered[svc] === new URL(h).origin ? 0 : 1;
    return hedged(svc, fn, hosts.slice().sort((x, y) => best(x) - best(y)));
  }
  for (const host of hosts) {
    await slot(svc);
    try { const data = await fn(host); delete down[host]; answered[svc] = new URL(host).origin; return { data, host: new URL(host).host }; }
    catch (e) {
      errors.push(new URL(host).host + ': ' + (e.name === 'AbortError' ? 'timed out' : e.message));
      if (e.refused) break;
      if (e.status !== 404 && e.status !== 400) down[host] = Date.now() + COOL;
    }
  }
  throw new Error(errors.join('; '));
}
function parseJSONTable(text) {
  const j = JSON.parse(text);           // non-JSON (VOTable error page) throws -> "didn't answer"
  if (!j.metadata || !Array.isArray(j.data)) throw new Error('unexpected reply');
  const names = j.metadata.map(m => m.name);
  return j.data.map(row => Object.fromEntries(names.map((n, i) => [n, row[i]])));
}
// VizieR asu-tsv. A valid reply carries "#INFO" lines and a "#RESOURCE" line.
function parseTSV(text) {
  if (!/#INFO/.test(text) || !/^#RESOURCE=/m.test(text)) throw new Error('unexpected reply');
  if (/#INFO\s+(QUERY_STATUS\s*=\s*)?ERROR|#\*\*\*\*/i.test(text) || /#INFO\s+Error=/i.test(text)) throw new Error('server reported an error');
  const lines = text.split('\n').filter(l => l.trim() && !l.startsWith('#'));
  if (!lines.length) return [];
  const head = lines[0].split('\t');
  const start = lines.findIndex(l => /^[-\t ]+$/.test(l));
  if (start < 0) throw new Error('unexpected reply');
  return lines.slice(start + 1).map(l => { const c = l.split('\t'); return Object.fromEntries(head.map((h, i) => [h, (c[i] || '').trim()])); });
}
const num = v => (v === null || v === undefined || v === '' ? NaN : Number(v));
function sepArcsec(ra1, d1, ra2, d2) {
  const R = Math.PI / 180;
  const a = Math.sin((d2 - d1) * R / 2) ** 2 + Math.cos(d1 * R) * Math.cos(d2 * R) * Math.sin((ra2 - ra1) * R / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(a))) / R * 3600;
}
function sexa(s, isRA) {
  const m = s.trim().match(/^([+-])?(\d{1,3})[: ](\d{1,2})[: ](\d{1,2}(\.\d+)?)$/);
  if (!m) return NaN;
  if (+m[3] >= 60 || +m[4] >= 60) return NaN;
  const v = (+m[2] + m[3] / 60 + m[4] / 3600) * (m[1] === '-' ? -1 : 1);
  return isRA ? (m[1] ? NaN : v * 15) : v;
}
// "ra dec [date]" in degrees or sexagesimal; date = YYYY-MM-DD[ HH:MM[:SS]] (UT) or JD
// galactic l, b (degrees) to ICRS
function fromGalactic(l, b) {
  const R = Math.PI / 180, d0 = 27.12825 * R, x = (122.93192 - l) * R, y = b * R;
  const dec = Math.asin(Math.sin(d0) * Math.sin(y) + Math.cos(d0) * Math.cos(y) * Math.cos(x)) / R;
  const ra = 192.85948 + Math.atan2(Math.cos(y) * Math.sin(x), Math.cos(d0) * Math.sin(y) - Math.sin(d0) * Math.cos(y) * Math.cos(x)) / R;
  return { ra: ((ra % 360) + 360) % 360, dec };
}
// "SDSS J123456.78+012345.6": survey names carry their position. Only full-precision ones are read.
function fromJName(text) {
  const m = text.trim().match(/^(?:[A-Za-z0-9][A-Za-z0-9 _-]*?)?J(\d\d)(\d\d)(\d\d(?:\.?\d+)?)([+\-\u2212])(\d\d)(\d\d)(\d\d(?:\.?\d+)?)$/);
  if (!m) return null;
  const sec = s => (s.includes('.') || s.length === 2 ? +s : +(s.slice(0, 2) + '.' + s.slice(2)));
  if (+m[1] > 23 || +m[2] > 59 || sec(m[3]) >= 60 || +m[5] > 90 || +m[6] > 59 || sec(m[7]) >= 60) return null;
  const ra = (+m[1] + m[2] / 60 + sec(m[3]) / 3600) * 15, dec = (+m[5] + m[6] / 60 + sec(m[7]) / 3600) * (m[4] === '+' ? 1 : -1);
  return Math.abs(dec) <= 90 ? { ra, dec } : null;
}
function parsePosition(line) {
  const g = line.trim().replace(/\u2212/g, '-').match(/^(?:gal(?:actic)?[ :]+(?:l ?= ?)?|l ?= ?)(\d+(?:\.\d+)?)[,; ]+(?:b ?= ?)?([+-]?\d+(?:\.\d+)?)$/i);
  if (g) return +g[1] < 360 && Math.abs(+g[2]) <= 90 ? Object.assign(fromGalactic(+g[1], +g[2]), { jd: null, timed: false }) : null;
  let s = line.trim().replace(/\u2212/g, '-'), jd = null, timed = false;
  const d = s.match(/[,; \t]+(\d{4}-\d\d-\d\d([T ]\d\d:\d\d(:\d\d(\.\d+)?)?Z?)?|JD ?24\d{5}(\.\d+)?)$/i);
  if (d) {
    const v = d[1];
    if (/^JD/i.test(v)) { jd = parseFloat(v.replace(/^JD ?/i, '')); timed = true; }
    else {
      timed = v.length > 10;
      const ms = Date.parse(timed ? v.replace(' ', 'T').replace(/Z?$/i, 'Z') : v + 'T00:00:00Z');
      // 30 February must be refused, not rolled into March
      if (isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== v.slice(0, 10)) return null;
      jd = ms / 86400000 + 2440587.5;
    }
    s = s.slice(0, d.index);
  }
  s = s.replace(/^coU\s*J(\d\d)(\d\d)(\d\d(?:\.\d+)?)([+-]\d\d)(\d\d)(\d\d(?:\.\d+)?)$/i, '$1:$2:$3 $4:$5:$6');
  s = s.replace(/(\d)\s*[hd°]\s*(\d{1,2})\s*[m'′]\s*(\d{1,2}(?:\.\d+)?)\s*[s"″]?/gi, '$1:$2:$3');
  let ra, dec, p;
  if ((p = s.match(/^(\d+(?:\.\d+)?)[,; \t]+([+-]?\d+(?:\.\d+)?)$/))) { ra = +p[1]; dec = +p[2]; }
  else if ((p = s.match(/^(\d{1,2}[: ]\d{1,2}[: ]\d{1,2}(?:\.\d+)?)[,; \t]+([+-]?\d{1,2}[: ]\d{1,2}[: ]\d{1,2}(?:\.\d+)?)$/))) { ra = sexa(p[1], true); dec = sexa(p[2], false); }
  else return null;
  if (!(ra >= 0 && ra < 360 && dec >= -90 && dec <= 90)) return null;
  return { ra, dec, jd, timed };
}
// co IDs: derived from catalogue numbers, so nothing has to be stored
const coFromGaia = id => 'coG-' + BigInt(id).toString(36).toUpperCase();
const coFromAsteroid = n => 'coA-' + n;
function parseCo(s) {
  let m = s.trim().match(/^co[-_ ]?g[-_ ]([0-9a-z]{1,13})$/i);      // needs the dash: 'Cogshall' is a name
  if (m) {
    let v = 0n;
    for (const ch of m[1].toLowerCase()) v = v * 36n + BigInt(parseInt(ch, 36));
    return { gaia: v.toString() };
  }
  m = s.trim().match(/^co[-_ ]?a[-_ ]?(\d{1,7})$/i);
  return m ? { asteroid: m[1] } : null;
}
const nearest = (rows, pos, raK, deK) => rows.map(r => Object.assign(r, { sep: sepArcsec(pos.ra, pos.dec, num(r[raK]), num(r[deK])) })).sort((a, b) => a.sep - b.sep);
const yearOf = jd => 2000 + (jd - 2451545) / 365.25;
// Smallest separation between the input and a catalogue star moved to the plausible input epochs.
// pm in mas/yr (RA component already times cos dec); ref = epoch of the catalogue position.
function moved(pos, ra, dec, pmra, pmdec, ref) {
  const epochs = pos.jd !== null ? [yearOf(pos.jd)] : [pos.epoch || 2000, 2000, 2016];
  return Math.min(...epochs.map(y => {
    const dt = y - ref, de = dec + (pmdec || 0) * dt / 3.6e6;
    const r = ra + (pmra || 0) * dt / 3.6e6 / Math.cos(dec * Math.PI / 180);
    return sepArcsec(pos.ra, pos.dec, r, de);
  }));
}
const fix = v => Number(v).toFixed(7);
// catalogue periods can arrive as 82.800000000000; show 82.8
const period = v => String(Number(Number(v).toPrecision(10)));
const WIDE = 60; // extra arcsec searched so that fast stars are not lost before correction
async function simbadCone(pos, rad) {
  const c = `${fix(pos.ra)},${fix(pos.dec)}`;
  const q = `SELECT TOP 200 main_id, otype, ra, dec, pmra, pmdec, coo_err_maj, DISTANCE(POINT('ICRS',ra,dec),POINT('ICRS',${c})) AS d FROM basic WHERE CONTAINS(POINT('ICRS',ra,dec),CIRCLE('ICRS',${c},${fix((rad + WIDE) / 3600)}))=1 OR (CONTAINS(POINT('ICRS',ra,dec),CIRCLE('ICRS',${c},${fix((rad + 300) / 3600)}))=1 AND (ABS(pmra)>500 OR ABS(pmdec)>500)) ORDER BY d`;
  const r = await failover('simbad', async h => parseJSONTable(await get(h, { method: 'POST', body: new URLSearchParams({ request: 'doQuery', lang: 'adql', format: 'json', query: q }) })));
  const hits = r.data.map(x => ({ name: x.main_id, info: 'type ' + x.otype + (x.coo_err_maj > 60000 ? ', position very uncertain' : ''), sep: moved(pos, x.ra, x.dec, x.pmra, x.pmdec, 2000) }));
  // CDS dates the CfA copy of SIMBAD, so say so: an object added later is not in it
  const host = r.host === 'simbad.cfa.harvard.edu' ? r.host + ', data to 2026-10-14' : r.host;
  return { host, hits: hits.filter(h => h.sep <= rad).sort((a, b) => a.sep - b.sep) };
}
function vizURL(host, params) { return host + '/viz-bin/asu-tsv?' + new URLSearchParams(params); }
// An empty VizieR reply also appears when a mirror lacks the table, so each host must
// first return rows for a position known to be occupied.
const CANARY = { 'B/vsx/vsx': '279.2347 +38.7837', 'I/355/gaiadr3': '269.4485 +4.7394', 'J/AJ/156/241/table4': '108.63314 -13.38661', 'J/ApJS/249/18/table2': '0.00056 +62.10163',
  'II/389/ps1_dr2': '291.3663 +42.7843', 'II/328/allwise': '291.3663 +42.7843', 'I/345/gaia2': '269.4485 +4.7394', 'II/366/catv2021': '291.3663 +42.7843', 'IV/39/tic82': '291.3663 +42.7843', 'II/246/out': '187.27792 +2.05239', 'II/335/galex_ais': '187.27792 +2.05239', 'VIII/65/nvss': '187.27792 +2.05239', 'J/A+A/588/A103/cat2rxs': '187.27792 +2.05239', 'J/A+A/682/A34/erass1-m': '187.27792 +2.05239', 'IX/70/csc21mas': '187.27792 +2.05239', 'IX/69/xmm4d13s': '187.27792 +2.05239', 'V/154/sdss16': '187.27792 +2.05239', 'II/368/sstsl2': '187.27792 +2.05239', 'V/164/dr5': '291.386 +42.70914', 'VIII/106/hppsc070': '233.73856 +23.50326', 'VIII/81B/sumss212': '294.85427 -63.71267' };
const proven = {};
async function vizQuery(source, params) {
  return failover('vizier', async h => {
    const key = h + source;
    if (!proven[key]) {
      const t = parseTSV(await get(vizURL(h, { '-source': source, '-c': CANARY[source], '-c.rs': 120, '-out.max': 1 })));
      if (!t.length) throw new Error('table ' + source + ' returned nothing for a known star');
      proven[key] = true;
    }
    return parseTSV(await get(vizURL(h, Object.assign({ '-source': source }, params))));
  });
}
const cone = (pos, radius, cols) => ({ '-c': `${fix(pos.ra)} ${pos.dec >= 0 ? '+' : ''}${fix(pos.dec)}`, '-c.rs': radius, '-out': cols, '-sort': '_r', '-out.max': 200 });
async function vsxAt(pos, rad) {
  const r = await vizQuery('B/vsx/vsx', Object.assign(cone(pos, rad, 'Name,Type,Period'), { '-out.add': '_RAJ,_DEJ' }));
  return { host: r.host, hits: nearest(r.data, pos, '_RAJ2000', '_DEJ2000').filter(x => x.sep <= rad + 1).map(x => ({ name: x.Name, info: [x.Type, x.Period && 'P=' + period(x.Period) + ' d'].filter(Boolean).join(', '), sep: x.sep })) };
}
// VSX lists positions for J2000, so a fast star given at another date is looked up where it was then
async function vsxCone(pos, rad) {
  const first = await vsxAt(pos, rad);
  if (first.hits.length) return first;
  const fast = await vizQuery('I/355/gaiadr3', Object.assign(cone(pos, rad + 300, 'RA_ICRS,DE_ICRS,pmRA,pmDE'), { PM: '>500' }));
  for (const s of fast.data) {
    const ra = num(s.RA_ICRS), dec = num(s.DE_ICRS), pa = num(s.pmRA) || 0, pd = num(s.pmDE) || 0;
    if (moved(pos, ra, dec, pa, pd, 2016) > rad) continue;
    const old = { ra: ra - 16 * pa / 3.6e6 / Math.cos(dec * Math.PI / 180), dec: dec - 16 * pd / 3.6e6, jd: null };
    const r = await vsxAt(old, rad);
    if (r.hits.length) return r;
  }
  return first;
}
async function gaiaCone(pos, rad) {
  const r = await vizQuery('I/355/gaiadr3', cone(pos, rad + WIDE, 'Source,RA_ICRS,DE_ICRS,pmRA,pmDE,Gmag,Plx,VarFlag,_r'));
  // second pass: stars fast enough to have left the first search circle
  const fast = await vizQuery('I/355/gaiadr3', Object.assign(cone(pos, rad + 300, 'Source,RA_ICRS,DE_ICRS,pmRA,pmDE,Gmag,Plx,VarFlag,_r'), { PM: '>500' }));
  const seen = new Set(r.data.map(x => x.Source));
  const hits = r.data.concat(fast.data.filter(x => !seen.has(x.Source))).map(x => ({ name: 'Gaia DR3 ' + x.Source, co: coFromGaia(x.Source), info: ['G=' + x.Gmag, x.Plx && 'plx=' + x.Plx + ' mas', x.VarFlag === 'VARIABLE' && 'flagged variable'].filter(Boolean).join(', '), variable: x.VarFlag === 'VARIABLE',
    sep: moved(pos, num(x.RA_ICRS), num(x.DE_ICRS), num(x.pmRA) || 0, num(x.pmDE) || 0, 2016) }));
  const near = hits.filter(h => h.sep <= rad).sort((a, b) => a.sep - b.sep);
  if (near.length) near[0].info += blend(near[0].name.replace('Gaia DR3 ', ''), r.data);
  return { host: r.host, hits: near };
}
// Survey photometry (ASAS-SN pixels especially) mixes light from close neighbours, so say when one is bright enough to matter
function blend(id, rows) {
  const me = rows.find(x => x.Source === id);
  if (!me || !num(me.Gmag)) return '';
  const near = rows.filter(x => x.Source !== id && num(x.Gmag) < num(me.Gmag) + 2.5)
    .map(x => ({ d: sepArcsec(num(me.RA_ICRS), num(me.DE_ICRS), num(x.RA_ICRS), num(x.DE_ICRS)), g: x.Gmag })).filter(x => x.d <= 16).sort((a, b) => a.d - b.d);
  return near.length ? ', blending risk: ' + near.length + ' comparably bright neighbour' + (near.length > 1 ? 's' : '') + ' within 16″ (nearest ' + near[0].d.toFixed(1) + '″, G=' + near[0].g + ')' : '';
}
async function skybotCone(pos, rad) {
  if (pos.jd === null || !pos.timed) return { skipped: 'needs observation date and time (UT)' };
  const p = new URLSearchParams({ '-ep': pos.jd.toFixed(6), '-ra': fix(pos.ra), '-dec': fix(pos.dec), '-rs': Math.max(rad, 60), '-mime': 'text', '-output': 'basic', '-observer': pos.site || '500', '-filter': '0', '-from': 'co-checker' });
  const r = await failover('skybot', async h => {
    const t = await get(h + '?' + p, undefined, 45000);  // HTTP 204 (empty) = nothing there
    if (t === '' || /No solar system object was found/i.test(t)) return [];
    if (!/#\s*Flag:\s*1/.test(t)) throw new Error('unexpected reply');
    return t.split('\n').filter(l => l.trim() && !l.startsWith('#')).map(l => l.split('|').map(x => x.trim()));
  });
  const hits = r.data.map(c => ({ name: (c[0] && c[0] !== '-' ? '(' + c[0] + ') ' : '') + c[1], co: /^\d+$/.test(c[0]) ? coFromAsteroid(c[0]) : null, info: c[4] + (c[5] ? ', V=' + c[5] : ''),
    sep: sepArcsec(pos.ra, pos.dec, sexa(c[2], true), sexa(c[3], false)) }));
  return { host: r.host, hits: hits.sort((a, b) => a.sep - b.sep) };
}
// further VizieR tables
function vizTable(table, cols, map) {
  return async (pos, rad) => {
    const r = await vizQuery(table, Object.assign(cone(pos, rad, cols), { '-out.add': '_RAJ,_DEJ' }));
    return { host: r.host, hits: nearest(r.data, pos, '_RAJ2000', '_DEJ2000').filter(x => x.sep <= rad + 1).map(x => Object.assign(map(x), { sep: x.sep })) };
  };
}
const list = (...a) => a.filter(Boolean).join(', ');
const atlasVar = vizTable('J/AJ/156/241/table4', 'ATOID,Class,fp-period,ls-Pday', x => ({ name: 'ATO ' + x.ATOID, info: list(x.Class && 'class ' + x.Class, (x['fp-period'] || x['ls-Pday']) && 'P=' + period(x['fp-period'] || x['ls-Pday']) + ' d') }));
const ztfVar = vizTable('J/ApJS/249/18/table2', 'ID,Type,Per', x => ({ name: x.ID, info: list(x.Type, x.Per && 'P=' + period(x.Per) + ' d') }));
const asassn = vizTable('II/366/catv2021', 'ASASSN-V,Type,Per', x => ({ name: 'ASASSN-V ' + x['ASASSN-V'], info: list(x.Type, x.Per && 'P=' + period(x.Per) + ' d') }));
const cat_twomass = vizTable('II/246/out', '2MASS,Jmag,Kmag', x => ({ name: '2MASS ' + x['2MASS'], info: list(x.Jmag && 'J=' + x.Jmag, x.Kmag && 'K=' + x.Kmag) }));
const cat_galex = vizTable('II/335/galex_ais', 'Name,FUVmag,NUVmag', x => ({ name: x['Name'], info: list(x.FUVmag && 'FUV=' + x.FUVmag, x.NUVmag && 'NUV=' + x.NUVmag) }));
const cat_nvss = vizTable('VIII/65/nvss', 'NVSS,S1.4', x => ({ name: 'NVSS ' + x['NVSS'], info: list(x['S1.4'] && '1.4 GHz ' + x['S1.4'] + ' mJy') }));
const cat_rosat = vizTable('J/A+A/588/A103/cat2rxs', '2RXS,Cts', x => ({ name: x['2RXS'], info: list(x.Cts && x.Cts + ' counts') }));
const cat_erosita = vizTable('J/A+A/682/A34/erass1-m', 'IAUName,MLFlux1', x => ({ name: x['IAUName'], info: list(x.MLFlux1 && 'flux ' + x.MLFlux1) }));
const cat_chandra = vizTable('IX/70/csc21mas', '2CXO', x => ({ name: x['2CXO'], info: '' }));
const cat_xmm = vizTable('IX/69/xmm4d13s', '4XMM,Flux8', x => ({ name: '4XMM ' + x['4XMM'], info: list(x.Flux8 && 'flux ' + x.Flux8) }));
const sdssAll = vizTable('V/154/sdss16', 'SDSS16,gmag,rmag,zsp,mode', x => ({ mode: x.mode, name: x.SDSS16, info: list(x.gmag && 'g=' + x.gmag, x.rmag && 'r=' + x.rmag, x.zsp && 'spectroscopic z=' + x.zsp) }));
// SDSS also lists repeat detections of one object (mode 2 and up): show the primary ones
const sdss = async (pos, rad) => { const r = await sdssAll(pos, rad); r.hits = r.hits.filter(h => h.mode !== '2' && h.mode !== '3'); return r; };
const spitzer = vizTable('II/368/sstsl2', 'Name,F3.6Ap1', x => ({ name: x.Name, info: list(x['F3.6Ap1'] && '3.6 µm ' + x['F3.6Ap1'] + ' µJy') }));
const lamost = vizTable('V/164/dr5', 'ObsID,snrg,z', x => ({ name: 'LAMOST ' + x.ObsID, info: list('spectrum', x.z && 'z=' + x.z, x.snrg && 'S/N(g)=' + x.snrg) }));
const herschel = vizTable('VIII/106/hppsc070', 'Name,Flux', x => ({ name: x.Name, info: list(x.Flux && '70 µm ' + x.Flux + ' mJy') }));
const sumssTable = vizTable('VIII/81B/sumss212', 'Mosaic,St', x => ({ name: 'SUMSS source', info: list(x.St && '843 MHz ' + x.St + ' mJy', x.Mosaic && 'mosaic ' + x.Mosaic) }));
const sumss = async (pos, rad) => pos.dec > -29 ? { skipped: 'southern sky only (Dec below −30°)' } : sumssTable(pos, rad);
const ps1 = vizTable('II/389/ps1_dr2', 'objID,gmag,rmag', x => ({ name: 'PS1 ' + x.objID, info: list(x.gmag && 'g=' + x.gmag, x.rmag && 'r=' + x.rmag) }));
const wise = vizTable('II/328/allwise', 'AllWISE,W1mag,W2mag', x => ({ name: 'AllWISE ' + x.AllWISE, info: list(x.W1mag && 'W1=' + x.W1mag, x.W2mag && 'W2=' + x.W2mag) }));
const tic = vizTable('IV/39/tic82', 'TIC,Tmag,Teff', x => ({ name: 'TIC ' + x.TIC, info: list(x.Tmag && 'T=' + x.Tmag, x.Teff && 'Teff=' + x.Teff + ' K') }));
async function alerce(pos, rad) {
  const r = await failover('alerce', async h => {
    const j = JSON.parse(await get(h + '?' + new URLSearchParams({ ra: fix(pos.ra), dec: fix(pos.dec), radius: rad, page_size: 20, count: 'false' }), undefined, 30000));
    if (!Array.isArray(j.items)) throw new Error('unexpected reply');
    return j.items;
  });
  return { host: r.host, hits: r.data.map(x => ({ name: x.oid, info: x.ndet + (x.ndet == 1 ? ' detection' : ' detections') + (x.class ? ', ' + x.class : ''), sep: sepArcsec(pos.ra, pos.dec, x.meanra, x.meandec) })).filter(h => h.sep <= rad + 1).sort((a, b) => a.sep - b.sep) };
}
// TNS, through ALeRCE's public search. It matches within about 3 arcsec and returns one object.
async function tnsCone(pos, rad) {
  const r = await failover('tns', async h => {
    const j = JSON.parse(await get(h, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ra: Number(fix(pos.ra)), dec: Number(fix(pos.dec)) }) }, 30000));
    // the rate limit arrives as an ordinary page saying 429
    if (j.id_code === 429) { const e = new Error('too many requests just now; try again in a minute'); e.refused = true; throw e; }
    // a match comes back with object_data and no status code; only an empty answer carries id_code
    if (!j.object_data && j.id_code !== 200) throw new Error('unexpected reply');
    return j.object_data ? [j.object_data] : [];
  });
  const hits = r.data.map(o => ({ name: (o.name_prefix || '') + ' ' + o.objname, info: list(o.object_type && o.object_type.name, o.discoverydate && 'found ' + String(o.discoverydate).slice(0, 10), o.discoverer), sep: sepArcsec(pos.ra, pos.dec, Number(o.radeg), Number(o.decdeg)) }));
  return { host: 'TNS via ' + r.host + (rad > 3 ? ', searched within about 3″ only' : ''), hits: hits.filter(h => h.sep <= rad) };
}
// through our own relay: these services do not let a web page read them
async function viaRelay(params) {
  // ESA's server often fails once and answers on the next try
  let last;
  for (let i = 0; i < 3; i++) {
    try { return await oneRelay(params); } catch (e) { last = e; if (/HTTP 404|refused/.test(e.message)) break; }
  }
  throw last;
}
function oneRelay(params) {
  return failover('relay', async h => {
    const j = JSON.parse(await get(h + '?' + new URLSearchParams(params), undefined, 35000));
    if (!Array.isArray(j.rows)) throw new Error('unexpected reply');
    return j.rows;
  });
}
// Where a named star with known proper motion sits at a catalogue's epoch, so that the relay's
// limited cone (120" at most) still reaches stars that have moved further than that since J2000.
function centre(pos, epoch) {
  if (!pos.pm || pos.jd !== null) return pos;
  const dt = epoch - (pos.epoch || 2000), dec = pos.dec + pos.pm[1] * dt / 3.6e6;
  const ra = ((pos.ra + pos.pm[0] * dt / 3.6e6 / Math.cos(pos.dec * Math.PI / 180)) % 360 + 360) % 360;
  return { ra, dec: Math.max(-90, Math.min(90, dec)) };
}
function relayCone(s, epoch, wide, map) {
  return async (pos, rad) => {
    let r;                            // the old relay answers 404: it has not been updated yet
    const at = centre(pos, epoch);
    const ask = radius => viaRelay({ s, ra: fix(at.ra), dec: fix(at.dec), r: radius });
    let full = false;
    try {
      r = await ask(Math.min(120, rad + wide));
      // 100 rows means the list was cut off. Unless it is sorted by distance, fetch the closest ones too.
      full = r.data.length >= 100 && r.data[0].sepd === undefined;
      if (full) r.data = (await ask(Math.min(rad, 5))).data.concat(r.data);
    }
    catch (e) { if (/HTTP 404/.test(e.message)) return { skipped: 'not connected yet' }; throw e; }
    const hits = r.data.map(x => Object.assign(map(x), { sep: moved(pos, num(x.ra), num(x.dec), num(x.pmra || x.sy_pmra) || 0, num(x.pmdec || x.sy_pmdec) || 0, epoch) }));
    const near = hits.filter(h => h.sep <= rad).sort((a, b) => a.sep - b.sep).filter((h, i, all) => i === 0 || h.name !== all[i - 1].name);
    if (!near.length && wide && pos.pmUnknown) throw new Error('the motion of this object is unknown because SIMBAD did not answer in time');
    if (full && !near.length && rad > 5) throw new Error('too many objects here to rule one out; use a smaller radius');
    return { host: r.host, hits: near };
  };
}
const ned = relayCone('ned', 2000, 0, x => ({ name: x.prefname, info: list(x.prefphytype, x.z && 'z=' + x.z) || 'object' }));
const exo = relayCone('exo', 2015.5, WIDE, x => ({ name: x.pl_name, info: list('host ' + x.hostname, x.disc_year && 'found ' + x.disc_year) }));
const dr4 = relayCone('dr4', 2017.5, WIDE, x => ({ name: 'Gaia DR4 ' + x.source_id, info: list(x.phot_g_mean_mag && 'G=' + Number(x.phot_g_mean_mag).toFixed(3), x.parallax && 'plx=' + Number(x.parallax).toFixed(4) + ' mas') }));
// [name, check, short id]. The first five are always run.
const SOURCES = [['SIMBAD', simbadCone, 'simbad'], ['VSX variables', vsxCone, 'vsx'], ['Gaia DR3', gaiaCone, 'gaia3'], ['Asteroids (SkyBoT)', skybotCone, 'skybot'], ['TNS transients', tnsCone, 'tns'],
  ['ATLAS variables', atlasVar, 'atlas'], ['ZTF variables', ztfVar, 'ztfvar'], ['ZTF alerts (ALeRCE)', alerce, 'alerce'], ['NED', ned, 'ned'], ['Exoplanet Archive', exo, 'exo'],
  ['Gaia DR4', dr4, 'dr4'], ['Pan-STARRS DR2', ps1, 'ps1'], ['AllWISE', wise, 'wise'], ['TESS Input Catalog', tic, 'tic'],
  ['ASAS-SN variables', asassn, 'asassn'],
  ['2MASS', cat_twomass, '2mass'], ['GALEX ultraviolet', cat_galex, 'galex'], ['NVSS radio', cat_nvss, 'nvss'], ['ROSAT X-ray', cat_rosat, 'rosat'], ['eROSITA X-ray', cat_erosita, 'erosita'], ['Chandra X-ray', cat_chandra, 'chandra'], ['XMM-Newton X-ray', cat_xmm, 'xmm'],
  ['SDSS DR16', sdss, 'sdss'], ['Spitzer', spitzer, 'spitzer'], ['LAMOST spectra', lamost, 'lamost'],
  ['Herschel 70 µm', herschel, 'herschel'], ['SUMSS radio', sumss, 'sumss']];

// status: match | none | failed | skipped
// Saved copies live in this browser only. They are shown when an archive fails.
function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem('co:' + key));
    localStorage.setItem('co:' + key, JSON.stringify(value));
  } catch (e) { return null; }           // storage blocked or full: carry on without it
}
async function checkSource(fn, pos, rad, id) {
  const key = [id || fn.name, fix(pos.ra), fix(pos.dec), rad, pos.jd, pos.timed, pos.epoch, pos.site].join('|');
  try {
    const r = await fn(pos, rad);
    if (r.skipped) return { status: 'skipped', note: r.skipped };
    const out = r.hits.length ? { status: 'match', hits: r.hits, host: r.host } : { status: 'none', host: r.host };
    store(key, Object.assign({ saved: new Date().toISOString().slice(0, 10) }, out));
    return out;
  } catch (e) {
    const old = store(key);
    // an old match is still worth showing; an old "no match" must never pass as a fresh one
    if (old && old.status === 'match') return { status: 'match', hits: old.hits, host: 'saved copy from ' + old.saved };
    return { status: 'failed', note: e.message + (old ? ' (no match when last checked, ' + old.saved + ')' : '') };
  }
}
// Gaia alone does not make an object "known": almost every star is in Gaia.
// opts.named: the input was a name, so a skipped asteroid check is expected and not worth saying
function verdict(res, rad, opts) {
  const [sim, vsx, gaia, ast] = res;
  const found = [];
  const has = i => res[i] && res[i].status === 'match';
  // a match more than 1" away may be a neighbour, not the object itself: say how far
  const away = (...idx) => { const s = Math.min(...idx.filter(has).map(i => res[i].hits[0].sep)); return s >= 1.05 ? ' ' + s.toFixed(1) + '″ away' : ''; };
  if (ast.status === 'match') found.push(ast.hits[0].sep <= (rad || 5) ? 'Asteroid at this position' + away(3) : 'Asteroid within 60″: check it');
  if (has(1)) found.push('Known variable' + away(1));
  if (has(0)) found.push('In SIMBAD' + away(0));
  if (has(4)) found.push('On TNS' + away(4));
  // Gaia's own variability flag counts: a star can be flagged there and be missing from VSX
  const flagged = gaia.status === 'match' && gaia.hits.find(h => h.variable);
  if (flagged) found.push('Variable in Gaia DR3' + (flagged.sep >= 1.05 ? ' ' + flagged.sep.toFixed(1) + '″ away' : ''));
  if (has(5) || has(6) || has(14)) found.push('In ATLAS/ZTF/ASAS-SN variable lists' + away(5, 6, 14));
  if (has(7)) found.push('ZTF alerts here' + away(7));
  if (has(8)) found.push('In NED' + away(8));
  if (has(9)) found.push('Planet host' + away(9));
  // Pan-STARRS, WISE and TIC list nearly every source, so they never decide the verdict
  const deciding = ['SIMBAD', 'VSX', 'Gaia', 'SkyBoT', 'TNS', 'ATLAS list', 'ZTF list', 'ALeRCE', 'NED', 'Exoplanet Archive', 'Gaia DR4', , , , 'ASAS-SN list'];
  // archives the user switched off are named, so a partial check never reads as a full one
  const off = deciding.filter((n, i) => n && res[i] && res[i].status === 'off');
  const dead = ['SIMBAD', 'VSX', 'Gaia', 'SkyBoT', 'TNS', 'ATLAS list', 'ZTF list', 'ALeRCE', 'NED', 'Exoplanet Archive', 'Gaia DR4'].filter((n, i) => res[i] && res[i].status === 'failed');
  if (res[14] && res[14].status === 'failed') dead.push('ASAS-SN list');
  const tail = (dead.length ? ' (' + dead.join(', ') + ' did not answer)' : '') + (off.length ? ' (not checked: ' + off.join(', ') + ')' : '') + (ast.status === 'skipped' && !(opts && opts.named) ? ' (asteroids not checked)' : '');
  if (found.length) return found.join(' + ') + tail;
  if (dead.length) return 'Incomplete: retry' + tail;
  if (off.length === deciding.filter(Boolean).length) return 'No verdict: only background catalogues were checked';
  if (off.length) return (gaia.status === 'match' || has(10) ? 'In Gaia' : 'No match in the archives checked') + tail;
  return (gaia.status === 'match' || has(10) ? 'Only in Gaia' : 'No match') + tail;
}
// asteroid / planet lookup by name or number; null = not found, throws = no answer
async function sso(text) {
  // "1P/Halley" and "3I/ATLAS" are listed under the number alone
  const t = text.trim().replace(/^\((\d+)\)\s*/, '$1').replace(/^(\d{1,4}[PDI])\/.*$/i, (m, n) => n.toUpperCase());
  const r = await failover('quaero', async h => {
    if (/^\d{1,7}$/.test(t)) {
      const j = JSON.parse(await get(h + 'search?' + new URLSearchParams({ q: '"' + t + '"', limit: 100 })));
      if (!Array.isArray(j.data)) throw new Error('unexpected reply');
      return j.data.find(o => String(o.title).startsWith('(' + t + ') ')) || null;
    }
    try {
      const o = JSON.parse(await get(h + encodeURIComponent(t.replace(/ /g, '_'))));
      if (!o || !o.name) throw new Error('unexpected reply');
      return o;
    } catch (e) { if (e.status === 404) return null; throw e; }
  });
  const o = r.data;
  if (!o || /exo/i.test(o.type || '')) return null;      // exoplanets have a sky position: not handled here
  const m = String(o.title || '').match(/^\((\d+)\)/);
  return { asteroid: o, label: t !== text.trim() && /^\d+[PDI]$/.test(t) ? text.trim() : o.title || o.name, co: m ? coFromAsteroid(m[1]) : null, names: o.aliases || [], ask: m ? { kind: 'asteroid', id: m[1] } : null };
}
// Numbered list (co1, co2, ...). A number, once given, is never reused or changed.
let REG = [];
const key = s => s.toLowerCase().replace(/^name /, '').replace(/\s+/g, '');
const setRegistry = list => { REG = list; };
function findCo(names) {
  const want = new Set(names.map(key));
  return REG.find(e => want.has('co' + e.co) || e.names.concat(e.name).some(n => want.has(key(n)))) || null;
}
const fromEntry = e => {
  const co = /^co/.test(e.co) ? e.co : 'co' + e.co;
  if (e.ra === null) return { asteroid: {}, label: e.name, co, names: e.names };     // moving objects have no fixed position
  return { pos: { ra: e.ra, dec: e.dec, jd: null }, label: e.name, co, names: e.names };
};
// The numbering service keeps a position but no proper motion, which the Gaia DR4 and planet
// searches need for the fastest stars. Ask SIMBAD for it; without an answer the entry is used as it is.
async function withMotion(r, text) {
  if (!r.pos) return r;
  // pmUnknown: we could not find out how the star moves, so an empty planet or DR4 search proves nothing
  if (HOSTS.simbad.every(h => down[h] > Date.now())) { r.pos.pmUnknown = true; return r; }
  const ids = [r.label, text.trim()].flatMap(n => { const q = String(n).replace(/'/g, "''"); return ["'" + q + "'", "'NAME " + q + "'", "'* " + q + "'", "'V* " + q + "'"]; });
  const adql = `SELECT TOP 1 b.pmra, b.pmdec FROM basic AS b JOIN ident AS i ON i.oidref=b.oid WHERE i.id IN (${ids.join(',')}) AND b.pmra IS NOT NULL`;
  const ask = failover('simbad', async h => parseJSONTable(await get(h, { method: 'POST', body: new URLSearchParams({ request: 'doQuery', lang: 'adql', format: 'json', query: adql }) }, 10000))).catch(() => null);
  const got = await Promise.race([ask, new Promise(ok => setTimeout(() => ok(null), 5000))]);
  const x = got && got.data[0];
  if (!got) r.pos.pmUnknown = true;
  if (x && x.pmra != null && x.pmdec != null) r.pos.pm = [num(x.pmra), num(x.pmdec)];
  return r;
}
// built-in list of stars, galaxies and nebulae: answers without any archive
let loading = null;
async function builtIn(text) {
  if (!g.NAMES) return null;
  if (!g.NAMES.ready()) {
    loading = loading || get('names.json?v=22', undefined, 20000).then(t => g.NAMES.load(JSON.parse(t))).catch(() => { loading = null; });
    await loading;
  }
  const h = g.NAMES.find(text);
  return h && { pos: { ra: h.ra, dec: h.dec, jd: null, epoch: 2000 }, label: h.label, ask: { kind: 'sky', id: text.trim() } };
}
// name lookup at NED or the Exoplanet Archive, through our relay
const nameAt = (s, name) => oneRelay({ s, name }).then(r => (r.data.length ? { row: r.data[0] } : {}), e => (/HTTP 400/.test(e.message) ? {} : { failed: true }));   // 400: relay without name lookup yet
const PLANETISH = /[0-9A-Za-z][ -][b-i]$|^(kepler|k2|toi|wasp|hat-p|hats|trappist|tres|xo|corot|kelt|ngts|qatar|hd|gj|lhs|toi)[ -]?\d/i;
async function simbadNames(main) {
  const q = `SELECT i.id FROM ident AS i JOIN ident AS k ON k.oidref=i.oidref WHERE k.id='${main.replace(/'/g, "''")}'`;
  const r = await failover('simbad', async h => parseJSONTable(await get(h, { method: 'POST', body: new URLSearchParams({ request: 'doQuery', lang: 'adql', format: 'json', query: q }) })));
  return r.data.map(x => x.id.replace(/\s+/g, ' '));
}
// Shared numbering service (co111 onwards). null = it has no such number.
const NUMBERER = 'https://co-numbers.deepnilray2006.workers.dev';
async function service(path, body, ms) {
  try { return JSON.parse(await get(NUMBERER + path, body && { method: 'POST', body: JSON.stringify(body) }, ms || 25000)); }
  catch (e) { if (e.status === 404) return null; throw e; }
}
// ask once per object per browser; a failure just leaves the object without a number for now
async function addNumber(r, ms) {
  if (!r.ask || /^co\d/.test(r.co || '')) return r;
  const k = 'num|' + r.ask.kind + '|' + r.ask.id;
  let co = store(k);
  if (!co) {
    try { const e = await service('/number', r.ask, ms); if (e) { co = e.co; store(k, co); } } catch (e) { /* try again next time */ }
  }
  if (co) r.co = co;
  return r;
}
// provisional name for a position nobody has catalogued: made from the coordinates, stores nothing
function coU(ra, dec) {
  const sx = (v, scale) => { const t = Math.round(v * 3600 * scale); return [Math.floor(t / 3600 / scale), Math.floor(t / 60 / scale) % 60, (t % (60 * scale)) / scale]; };
  const two = (n, d) => (n < 10 ? '0' : '') + n.toFixed(d || 0);
  const a = sx(ra / 15, 100), b = sx(Math.abs(dec), 10);
  return 'coU J' + two(a[0] % 24) + two(a[1]) + two(a[2], 2) + (dec < 0 ? '-' : '+') + two(b[0]) + two(b[1]) + two(b[2], 1);
}
// name / ID lookup, falling back to the last answer saved in this browser
async function resolve(text) {
  const listed = findCo([text]);
  if (listed) return fromEntry(listed);          // works even with every archive down
  const saved = 'name|' + text.trim().toLowerCase();
  const n = text.trim().match(/^co\s*(\d{1,9})$/i);
  if (!n) {                         // already numbered: answer at once, even with the archives down
    try { const known = await service('/find?' + new URLSearchParams({ q: text.trim() }), null, 4000); if (known) return await withMotion(fromEntry(known), text); } catch (x) { /* ask the archives */ }
  }
  try {
    if (n) { const e = await service('/co/' + n[1]); if (!e) return null; const r = await withMotion(fromEntry(e), e.name || text); store(saved, r); return r; }
    // The built-in list answers at once, but its star positions are not all at epoch 2000
    // (Proxima Centauri is ~18" off), so fast-moving stars were missed. Ask the archives first
    // and use the built-in position only when they are slow or down.
    const local = !parseCo(text.trim()) && await builtIn(text);
    // every SIMBAD mirror failed in the last 10 minutes: do not make each name in a long list wait again
    if (local && HOSTS.simbad.every(h => down[h] > Date.now())) { local.pos.pmUnknown = true; return await addNumber(local, 5000); }
    let r = null;
    if (local) r = await Promise.race([lookup(text).catch(() => null), new Promise(ok => setTimeout(() => ok(null), LOCALWAIT))]);
    else r = await lookup(text);
    if (r && local && r.asteroid) r = null;          // a star's name that is also an asteroid's: keep the star
    if (r && local && r.pos) { r.label = local.label; r.pos.epoch = 2000; }
    if (r) { await addNumber(r); store(saved, r); return r; }
    if (local) { local.pos.pmUnknown = true; return await addNumber(local, 5000); }
    return readName(text);
  } catch (e) {
    const old = store(saved) || readName(text);
    if (old) return old;
    throw e;
  }
}
function readName(text) {
  const p = fromJName(text);
  return p && { pos: { ra: p.ra, dec: p.dec, jd: null }, label: text.trim() + ' (position read from the name)' };
}
async function lookup(text) {
  const t = text.trim(), co = parseCo(t);
  const g4 = t.match(/^gaia\s*dr4\s+(\d{5,19})$/i);
  if (g4) {                        // DR4 source numbers are their own set; no co number is given for them yet
    let r;
    try { r = await viaRelay({ s: 'dr4', id: g4[1] }); }
    catch (e) { if (/HTTP 404/.test(e.message)) throw new Error('Gaia DR4 is not connected yet; enter the position instead'); throw e; }
    if (!r.data.length) return null;
    return { pos: { ra: num(r.data[0].ra), dec: num(r.data[0].dec), jd: null, epoch: 2017.5 }, label: 'Gaia DR4 ' + g4[1] };
  }
  const g2 = t.match(/^gaia\s*dr2\s+(\d{5,19})$/i);
  if (g2) {
    const r = await vizQuery('I/345/gaia2', { Source: g2[1], '-out': 'Source', '-out.add': '_RAJ,_DEJ' });
    return r.data.length ? { pos: { ra: num(r.data[0]._RAJ2000), dec: num(r.data[0]._DEJ2000), jd: null }, label: 'Gaia DR2 ' + g2[1] } : null;
  }
  const z = t.match(/^ZTF\d\d[a-z]{7}$/i);
  if (z) {
    const id = t.slice(0, 3).toUpperCase() + t.slice(3).toLowerCase();
    const r = await failover('alerce', async h => JSON.parse(await get(h + '?' + new URLSearchParams({ oid: id, count: 'false' }), undefined, 30000)));
    if (!Array.isArray(r.data.items)) throw new Error('ALeRCE: unexpected reply');
    const o = r.data.items.find(x => x.oid === id);
    return o ? { pos: { ra: o.meanra, dec: o.meandec, jd: null }, label: id } : null;
  }
  const gm = t.match(/^gaia\s*(dr3)\s+(\d{5,19})$/i);
  if ((co && co.gaia) || gm) {
    const id = co ? co.gaia : gm[2];
    const r = await vizQuery('I/355/gaiadr3', { Source: id, '-out': 'Source,RA_ICRS,DE_ICRS' });
    if (!r.data.length) return null;
    return { pos: { ra: num(r.data[0].RA_ICRS), dec: num(r.data[0].DE_ICRS), jd: null, epoch: 2016 }, label: 'Gaia DR3 ' + id, co: coFromGaia(id), ask: { kind: 'gaia', id } };
  }
  if (co && co.asteroid) return sso(co.asteroid);
  const q = t.replace(/'/g, "''"), errors = [];
  const atNed = nameAt('ned', t);      // started now, used only if SIMBAD has nothing
  try {
    const adql = `SELECT TOP 1 b.main_id, b.ra, b.dec, b.pmra, b.pmdec FROM basic AS b JOIN ident AS i ON i.oidref=b.oid WHERE i.id IN ('${q}','NAME ${q}','* ${q}','V* ${q}') AND b.ra IS NOT NULL`;
    const r = await failover('simbad', async h => parseJSONTable(await get(h, { method: 'POST', body: new URLSearchParams({ request: 'doQuery', lang: 'adql', format: 'json', query: adql }) }, 10000)));
    if (r.data.length) {
      const main = r.data[0].main_id;
      let names = [];
      try { names = await simbadNames(main); } catch (e) { /* the position still works */ }
      const hit = findCo(names.concat(main));
      const pm = r.data[0].pmra != null && r.data[0].pmdec != null ? [num(r.data[0].pmra), num(r.data[0].pmdec)] : undefined;
      return { pos: { ra: r.data[0].ra, dec: r.data[0].dec, jd: null, pm }, label: main, co: hit ? 'co' + hit.co : undefined, names, ask: { kind: 'sky', id: main.replace(/\s+/g, ' ') } };
    }
  } catch (e) { errors.push('SIMBAD'); }
  const found = (row, label) => ({ pos: { ra: num(row.ra), dec: num(row.dec), jd: null }, label });
  if (PLANETISH.test(t) && !/[ \d][A-D]$/.test(t)) {
    const x = await nameAt('exo', t);
    if (x.row) return found(x.row, x.row.pl_name.toLowerCase() === t.toLowerCase() ? x.row.pl_name : x.row.hostname + ' (planet host)');
    if (x.failed) errors.push('Exoplanet Archive');
  }
  try { const a = await sso(t); if (a) return a; } catch (e) { errors.push('SsODNet'); }
  try {
    const r = await vizQuery('B/vsx/vsx', { Name: '==' + t, '-out': 'Name', '-out.add': '_RAJ,_DEJ' });
    if (r.data.length) return { pos: { ra: num(r.data[0]._RAJ2000), dec: num(r.data[0]._DEJ2000), jd: null }, label: r.data[0].Name, ask: { kind: 'vsx', id: r.data[0].Name } };
  } catch (e) { errors.push('VSX'); }
  const n = await atNed;
  if (n.row) return found(n.row, n.row.prefname);
  if (n.failed) errors.push('NED');
  if (errors.length) throw new Error(errors.join(', ') + ' did not answer');
  return null;
}
g.CO = { web, stop, resume, fromJName, fromGalactic, coU, setRegistry, findCo, SOURCES, checkSource, verdict, resolve, parsePosition, parseCo, coFromGaia, coFromAsteroid, parseTSV, sepArcsec, MAXROWS };
if (typeof module !== 'undefined') module.exports = g.CO;
})(typeof window !== 'undefined' ? window : globalThis);
