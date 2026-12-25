// co numbering service: Cloudflare Worker + D1 (binding DB). Free plan.
// A number is given only after an archive confirms the object, is never reused,
// and one object keeps one number because all its identifiers point to it.
const ORIGIN = 'https://deepnilray.github.io';
const ALLOWED = [ORIGIN, 'https://omnisky.tech'];
const REGISTRY = ORIGIN + '/co/registry.json';
const DAILY = 300;      // new numbers per day, all visitors (protects the free write quota)
const PER_IP = 30;      // new-object requests per address per hour (soft, per server instance)
const SIMBAD = ['https://simbad.idia.ac.za/simbad/sim-tap/sync', 'https://simbad.cfa.harvard.edu/simbad/sim-tap/sync'];
const VIZIER = ['https://vizier.cfa.harvard.edu', 'https://vizier.idia.ac.za'];
const hits = new Map();
const used = new Map();                       // relay requests per address this hour (soft, per server instance)
const RELAY_PER_IP = 1500;
const RESOLVE_PER_IP = 600;
let ready = false;

export const key = s => String(s).replace(/\s+/g, ' ').trim().replace(/^NAME /, '');

async function setup(db) {
  if (ready) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS obj (co INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, ra REAL, dec REAL, names TEXT NOT NULL, created TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS alias (key TEXT PRIMARY KEY, co INTEGER NOT NULL) WITHOUT ROWID'),
    db.prepare('CREATE INDEX IF NOT EXISTS alias_nocase ON alias (key COLLATE NOCASE)'),
    db.prepare('CREATE INDEX IF NOT EXISTS obj_created ON obj (created)')
  ]);
  if (!await db.prepare('SELECT 1 AS x FROM obj LIMIT 1').first()) {
    const r = await fetch(REGISTRY);
    if (!r.ok) throw new Error('registry ' + r.status);
    const list = await r.json();
    const objs = list.map(e => [e.co, e.name.replace(/\s+/g, ' '), e.ra, e.dec, JSON.stringify(e.names)]);
    const al = list.flatMap(e => e.names.concat(e.name).map(n => ['s:' + key(n), e.co]));
    await db.batch([
      db.prepare("INSERT OR IGNORE INTO obj (co,name,ra,dec,names,created) SELECT value->>0, value->>1, value->>2, value->>3, value->>4, 'seed' FROM json_each(?)").bind(JSON.stringify(objs)),
      db.prepare('INSERT OR IGNORE INTO alias (key,co) SELECT value->>0, value->>1 FROM json_each(?)').bind(JSON.stringify(al))
    ]);
  }
  ready = true;
}

const entry = o => o && { co: 'co' + o.co, name: o.name, ra: o.ra, dec: o.dec, names: JSON.parse(o.names) };
const byCo = async (db, n) => entry(await db.prepare('SELECT * FROM obj WHERE co=?').bind(n).first());
async function byKeys(db, keys) {
  const r = await db.prepare('SELECT co FROM alias WHERE key IN (SELECT value FROM json_each(?)) ORDER BY co LIMIT 1').bind(JSON.stringify(keys)).first();
  return r ? byCo(db, r.co) : null;
}

// try each mirror; a refusal (403/429) stops, we do not hop mirrors to dodge it
async function ask(urls, make) {
  let last;
  for (const u of urls) {
    try {
      const [url, opts] = make(u);
      const r = await fetch(url, Object.assign({ signal: AbortSignal.timeout(8000) }, opts));
      if (r.status === 403 || r.status === 429) { last = new Error('refused'); break; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.text();
    } catch (e) { last = e; }
  }
  throw last;
}
async function adql(query) {
  const t = await ask(SIMBAD, u => [u, { method: 'POST', body: new URLSearchParams({ request: 'doQuery', lang: 'adql', format: 'json', query }) }]);
  const j = JSON.parse(t);
  if (!Array.isArray(j.data)) throw new Error('unexpected reply');
  return j.data;
}
// null = SIMBAD answered and has no such object; throws = no answer
async function simbad(name) {
  const q = name.replace(/'/g, "''");
  const rows = await adql(`SELECT TOP 1 b.oid, b.main_id, b.ra, b.dec FROM basic AS b JOIN ident AS i ON i.oidref=b.oid WHERE i.id IN ('${q}','NAME ${q}','* ${q}','V* ${q}')`);
  if (!rows.length) return null;
  const [oid, main, ra, dec] = rows[0];
  const names = (await adql(`SELECT TOP 100 id FROM ident WHERE oidref=${Number(oid)}`)).map(x => key(x[0]));
  const m = key(main);
  return { name: m, ra, dec, names, keys: [...new Set([m, ...names])].map(n => 's:' + n) };
}
async function vizier(source, params, width) {
  const t = await ask(VIZIER, h => [h + '/viz-bin/asu-tsv?' + new URLSearchParams(Object.assign({ '-source': source }, params)), {}]);
  if (!/^#RESOURCE=/m.test(t) || /#INFO\s+Error=|#\*\*\*\*/i.test(t)) throw new Error('unexpected reply');
  const lines = t.split('\n').filter(l => l.trim() && !l.startsWith('#'));
  const start = lines.findIndex(l => /^[-\t ]+$/.test(l));
  return start < 0 ? null : (lines[start + 1] || '').split('\t').slice(0, width).map(x => x.trim()).filter(Boolean);
}

// returns { name, ra, dec, names, keys } for a confirmed object, else null
export async function confirm(kind, id) {
  if (kind === 'asteroid') {
    const t = await ask(['https://api.ssodnet.imcce.fr/quaero/1/sso/'], h => [h + 'search?' + new URLSearchParams({ q: '"' + id + '"', limit: 100 }), {}]);
    const o = (JSON.parse(t).data || []).find(x => String(x.title).startsWith('(' + id + ') '));
    if (!o) return null;
    return { name: o.title, ra: null, dec: null, names: (o.aliases || []).slice(0, 100), keys: ['a:' + id] };
  }
  if (kind === 'gaia') {
    const s = await simbad('Gaia DR3 ' + id);       // if SIMBAD is down this throws: no number, so no duplicate
    if (s) return s;
    const c = await vizier('I/355/gaiadr3', { Source: id, '-out': 'Source,RA_ICRS,DE_ICRS' }, 3);
    if (!c || c[0] !== id) return null;
    const n = 'Gaia DR3 ' + id;
    return { name: n, ra: Number(c[1]), dec: Number(c[2]), names: [n], keys: ['s:' + n] };
  }
  const s = await simbad(id);
  if (s || kind !== 'vsx') return s;
  const c = await vizier('B/vsx/vsx', { Name: '==' + id, '-out': 'Name', '-out.add': '_RAJ,_DEJ' }, 9);
  if (!c || !c.includes(id)) return null;
  const rest = c.filter(x => x !== id).map(Number);
  return { name: id, ra: rest[0], dec: rest[1], names: [id], keys: ['s:' + key(id)] };
}

function valid(kind, id) {
  if (typeof id !== 'string') return false;
  if (kind === 'asteroid') return /^[1-9]\d{0,6}$/.test(id);
  if (kind === 'gaia') return /^\d{5,19}$/.test(id);
  return (kind === 'sky' || kind === 'vsx') && /^[\w .+\-*\[\]():'\/]{1,80}$/.test(id) && !id.includes('==');
}

async function number(db, kind, id, ip) {
  if (kind === 'sky' || kind === 'vsx') id = key(id);
  const first = kind === 'asteroid' ? 'a:' + id : kind === 'gaia' ? 's:Gaia DR3 ' + id : 's:' + id;
  let found = await byKeys(db, [first]);
  if (found) return [200, found];
  const hour = Math.floor(Date.now() / 3600000), h = hits.get(ip);
  if (h && h.hour === hour && h.n >= PER_IP) return [429, { error: 'too many new objects from your address this hour' }];
  if (hits.size > 5000) hits.clear();
  hits.set(ip, { hour, n: h && h.hour === hour ? h.n + 1 : 1 });
  let o;
  try { o = await confirm(kind, id); } catch (e) { return [503, { error: 'the archive did not answer, so no number was given' }]; }
  if (!o) return [404, { error: 'not confirmed by the archive' }];
  found = await byKeys(db, o.keys);
  if (found) return [200, found];
  const today = new Date().toISOString().slice(0, 10);
  const c = await db.prepare('SELECT COUNT(*) AS n FROM obj WHERE created=?').bind(today).first();
  if (c.n >= DAILY) return [429, { error: 'the daily limit for new numbers is reached' }];
  try {
    await db.batch([
      db.prepare('INSERT INTO obj (name,ra,dec,names,created) VALUES (?,?,?,?,?)').bind(o.name, o.ra, o.dec, JSON.stringify(o.names), today),
      db.prepare("INSERT INTO alias (key,co) SELECT value, (SELECT seq FROM sqlite_sequence WHERE name='obj') FROM json_each(?)").bind(JSON.stringify(o.keys))
    ]);
  } catch (e) { /* someone else numbered it at the same moment: read theirs */ }
  found = await byKeys(db, o.keys);
  return found ? [200, found] : [500, { error: 'could not save' }];
}

// Relay for archives that send no CORS header. Only these fixed queries can be run.
const RELAY = {
  dr4: { url: 'https://gea.esac.esa.int/tap-server/tap/sync', ra: 'ra', dec: 'dec', frame: 'ICRS',
    sql: 'SELECT TOP 100 source_id, ra, dec, pmra, pmdec, phot_g_mean_mag, parallax FROM gaiadr4.gaia_source', id: 'source_id', near: true },
  ned: { url: 'https://ned.ipac.caltech.edu/tap/sync', ra: 'ra', dec: 'dec', frame: 'J2000',
    sql: 'SELECT TOP 100 prefname, ra, dec, prefphytype, z FROM objdir', near: true },
  exo: { url: 'https://exoplanetarchive.ipac.caltech.edu/TAP/sync', ra: 'ra', dec: 'dec', box: true,
    sql: 'select pl_name, hostname, ra, dec, sy_pmra, sy_pmdec, disc_year from pscomppars' }
};
export function csv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  if (!rows.length || !['ra', 'dec'].every(k => rows[0].some(h => h.trim().toLowerCase() === k))) throw new Error('unexpected reply');   // error pages are XML or HTML
  const head = rows.shift().map(h => h.trim().toLowerCase());
  if (rows.some(r => r.length !== head.length && r.join('').trim())) throw new Error('cut-off reply');
  return rows.filter(r => r.length === head.length).map(r => Object.fromEntries(head.map((h, i) => [h, r[i].trim()])));
}
// a square around the circle; the page filters by true separation
function box(ra, dec, r) {
  const half = Math.min(180, r / Math.max(Math.cos(dec * Math.PI / 180), 1e-3));
  const lo = (ra - half + 360) % 360, hi = (ra + half) % 360;
  const inRa = half >= 180 ? 'ra>=0' : lo <= hi ? `ra between ${lo.toFixed(7)} and ${hi.toFixed(7)}` : `(ra>=${lo.toFixed(7)} or ra<=${hi.toFixed(7)})`;
  return `${inRa} and dec between ${(dec - r).toFixed(7)} and ${(dec + r).toFixed(7)}`;
}
// name to position, when SIMBAD cannot answer
const NAME = /^[A-Za-z0-9 .+\-*'()\[\]\/]{1,60}$/;
export async function byName(s, name) {
  if (!NAME.test(name)) return null;
  if (s === 'ned') {
    const res = await fetch('https://ned.ipac.caltech.edu/srs/ObjectLookup', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: { v: name } }), signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json(), p = j.Preferred, q = p && p.Position;
    if (j.StatusCode !== 100) throw new Error('unexpected reply');
    return { rows: j.ResultCode === 3 && q ? [{ prefname: p.Name, ra: q.RA, dec: q.Dec }] : [] };
  }
  if (s === 'exo') {
    const v = name.replace(/\s+/g, ' ').trim().toUpperCase().replace(/(\d) ?([B-I])$/, '$1 $2').replace(/'/g, "''");
    const d = await tap(RELAY.exo.url, `${RELAY.exo.sql} WHERE upper(pl_name)='${v}' or upper(hostname)='${v}'`);
    d.rows.sort((a, b) => (b.pl_name.toUpperCase() === v) - (a.pl_name.toUpperCase() === v));
    return { rows: d.rows.slice(0, 1) };
  }
  return null;
}
async function tap(url, q) {
  const res = await fetch(url + '?' + new URLSearchParams({ REQUEST: 'doQuery', LANG: 'ADQL', FORMAT: 'csv', QUERY: q }), { signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return { rows: csv(await res.text()) };
}
export async function relay(p) {
  if (p.get('name') !== null) return byName(p.get('s'), p.get('name'));
  const s = Object.prototype.hasOwnProperty.call(RELAY, p.get('s')) ? RELAY[p.get('s')] : null;
  if (!s) return null;
  let where;
  const id = p.get('id');
  if (id !== null) {
    if (!s.id || !/^\d{5,19}$/.test(id)) return null;
    where = `${s.id}=${id}`;
  } else {
    const ra = Number(p.get('ra')), dec = Number(p.get('dec')), r = Number(p.get('r'));
    if (p.get('ra') === null || p.get('dec') === null || !(ra >= 0 && ra < 360 && dec >= -90 && dec <= 90 && r > 0 && r <= 120)) return null;
    where = s.box ? box(ra, dec, r / 3600)    // this archive's firewall refuses the geometry functions
      : `CONTAINS(POINT('${s.frame}',${s.ra},${s.dec}),CIRCLE('${s.frame}',${ra.toFixed(7)},${dec.toFixed(7)},${(r / 3600).toFixed(7)}))=1`;
  }
  if (s.near && id === null) {
    const c = `POINT('${s.frame}',${Number(p.get('ra')).toFixed(7)},${Number(p.get('dec')).toFixed(7)})`;
    return tap(s.url, `${s.sql.replace(' FROM ', `, DISTANCE(POINT('${s.frame}',${s.ra},${s.dec}),${c}) AS sepd FROM `)} WHERE ${where} ORDER BY sepd`);
  }
  return tap(s.url, `${s.sql} WHERE ${where}`);
}

// name to position: SIMBAD mirrors first, then NED and the Exoplanet Archive. "Not found" only when all three answered.
export async function resolveName(name) {
  name = name.replace(/\s+/g, ' ').trim();
  if (!NAME.test(name)) return { status: 400, body: { error: 'give ?name= with up to 60 plain characters' } };
  const found = (row, source) => ({ status: 200, body: { query: name, name: row.name, ra: Number(row.ra), dec: Number(row.dec), source } });
  let failed = 0;
  try {
    const sql = `SELECT TOP 1 b.main_id, b.ra, b.dec FROM ident i JOIN basic b ON b.oid = i.oidref WHERE i.id = '${name.replace(/'/g, "''")}' AND b.ra IS NOT NULL`;
    const d = JSON.parse(await ask(SIMBAD, u => [u + '?' + new URLSearchParams({ request: 'doQuery', lang: 'adql', format: 'json', query: sql })])).data;
    if (d.length) return found({ name: d[0][0], ra: d[0][1], dec: d[0][2] }, 'SIMBAD');
  } catch (e) { failed++; }
  for (const [s, source] of [['ned', 'NED'], ['exo', 'NASA Exoplanet Archive']]) {
    try {
      const row = (await byName(s, name)).rows[0];
      if (row) return found({ name: row.prefname || row.pl_name || row.hostname, ra: row.ra, dec: row.dec }, source);
    } catch (e) { failed++; }
  }
  return failed ? { status: 502, body: { error: 'an archive did not answer, so this is not a "not found"' } } : { status: 404, body: { error: 'not found' } };
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin');
    const head = { 'Access-Control-Allow-Origin': ALLOWED.includes(origin) ? origin : ORIGIN, 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', 'Content-Type': 'application/json' };
    const out = (status, body) => new Response(JSON.stringify(body), { status, headers: head });
    if (req.method === 'OPTIONS') return new Response(null, { headers: head });
    const url = new URL(req.url);
    if (url.pathname === '/resolve') {                       // public name lookup for programs, any origin
      const open = Object.assign({}, head, { 'Access-Control-Allow-Origin': '*' });
      const send = (status, body) => new Response(JSON.stringify(body), { status, headers: open });
      const ip = req.headers.get('CF-Connecting-IP') || '', hour = Math.floor(Date.now() / 3600000), u = used.get(ip);
      if (u && u.hour === hour && u.n >= RESOLVE_PER_IP) return send(429, { error: 'too many requests this hour' });
      if (used.size > 5000) used.clear();
      used.set(ip, { hour, n: u && u.hour === hour ? u.n + 1 : 1 });
      const r = await resolveName(url.searchParams.get('name') || '');
      return send(r.status, r.body);
    }
    if (origin && !ALLOWED.includes(origin)) return out(403, { error: 'wrong origin' });
    if (url.pathname === '/relay') {
      if (!ALLOWED.includes(origin)) return out(403, { error: 'wrong origin' });
      const ip = req.headers.get('CF-Connecting-IP') || '', hour = Math.floor(Date.now() / 3600000), u = used.get(ip);
      if (u && u.hour === hour && u.n >= RELAY_PER_IP) return out(429, { error: 'too many requests this hour' });
      if (used.size > 5000) used.clear();
      used.set(ip, { hour, n: u && u.hour === hour ? u.n + 1 : 1 });
      try { const d = await relay(url.searchParams); return d ? out(200, d) : out(400, { error: 'bad request' }); }
      catch (e) { return out(502, { error: 'the archive did not answer' }); }
    }
    try {
      await setup(env.DB);
      if (req.method === 'GET') {
        const n = url.pathname.match(/^\/co\/(\d{1,9})$/);
        let found = null;
        if (n) found = await byCo(env.DB, Number(n[1]));
        else if (url.pathname === '/find') {
          const t = key(url.searchParams.get('q') || '').slice(0, 80);
          const r = await env.DB.prepare('SELECT DISTINCT co FROM alias WHERE key COLLATE NOCASE IN (SELECT value FROM json_each(?)) LIMIT 2')
            .bind(JSON.stringify(['s:' + t, 's:* ' + t, 's:V* ' + t])).all();
          if (r.results.length === 1) found = await byCo(env.DB, r.results[0].co);
        } else if (url.pathname === '/') {
          return out(200, await env.DB.prepare('SELECT COUNT(*) AS objects, MAX(co) AS highest FROM obj').first());
        }
        return found ? out(200, found) : out(404, { error: 'not numbered' });
      }
      if (req.method === 'POST' && url.pathname === '/number' && ALLOWED.includes(origin)) {
        const text = await req.text();
        let b;
        try { b = JSON.parse(text.slice(0, 500)); } catch (e) { return out(400, { error: 'bad request' }); }
        if (!b || !valid(b.kind, b.id)) return out(400, { error: 'bad request' });
        return out(...await number(env.DB, b.kind, b.id, req.headers.get('CF-Connecting-IP') || ''));
      }
      return out(404, { error: 'not found' });
    } catch (e) { return out(500, { error: 'service error' }); }
  }
};
