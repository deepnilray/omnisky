// mocked network: does a built-in star now take SIMBAD's position, and fall back when SIMBAD is down?
const fs = require('fs'), path = require('path'), dir = __dirname;
let simbadUp = true, numbered = false; const relayAsked = [];
global.fetch = async (url, opts) => {
  const u = String(url), ok = (body, status = 200) => ({ ok: status < 400, status, text: async () => body });
  if (u.startsWith('names.json')) return ok(fs.readFileSync(path.join(dir, 'names.json'), 'utf8'));
  if (u.includes('workers.dev') && u.includes('s=exo')) { relayAsked.push(new URL(u).searchParams); return ok(JSON.stringify({ rows: [] })); }
  if (numbered && u.includes('/find')) return ok(JSON.stringify({ co: 'co118', name: 'HD 217987', ra: 346.46682, dec: -35.85307, names: [] }));
  if (u.includes('workers.dev')) return ok('{"error":"not numbered"}', 404);
  if (u.includes('sim-tap')) {
    if (!simbadUp) throw new TypeError('Failed to fetch');
    const q = opts.body.get('query');
    if (/^SELECT TOP 1 b.pmra/.test(q)) return ok(JSON.stringify({ metadata: [{ name: 'pmra' }, { name: 'pmdec' }], data: [[6765.995, 1330.285]] }));
    if (/FROM ident AS i JOIN/.test(q)) return ok(JSON.stringify({ metadata: [{ name: 'id' }], data: [['NAME Proxima Centauri'], ['V* V645 Cen']] }));
    return ok(JSON.stringify({ metadata: [{ name: 'main_id' }, { name: 'ra' }, { name: 'dec' }, { name: 'pmra' }, { name: 'pmdec' }], data: [['NAME Proxima Centauri', 217.42895, -62.67949, -3781.306, 769.766]] }));
  }
  throw new TypeError('Failed to fetch');
};
global.window = undefined;
const N = require(path.join(dir, 'names.js')); globalThis.NAMES = N;
const CO = require(path.join(dir, 'core.js'));
(async () => {
  let r = await CO.resolve('Proxima Centauri');
  console.log('SIMBAD up  :', r.label, r.pos.ra, r.pos.dec);
  if (Math.abs(r.pos.ra - 217.42895) > 1e-6) throw new Error('did not use SIMBAD position');
  // the Exoplanet Archive (epoch 2015.5) is asked where Proxima sat then, about 59" from J2000
  const exo = CO.SOURCES.find(s => s[2] === 'exo')[1];
  await CO.checkSource(exo, r.pos, 5, 'exo');
  const p = relayAsked[0], off = CO.sepArcsec(r.pos.ra, r.pos.dec, Number(p.get('ra')), Number(p.get('dec')));
  console.log('exo cone moved by', off.toFixed(1), 'arcsec');
  if (Math.abs(off - 59.9) > 1) throw new Error('relay cone not moved to the catalogue epoch');
  numbered = true;                                 // a star that already has a co number
  r = await CO.resolve('Lacaille 9352');
  if (!r.pos.pm || Math.abs(r.pos.pm[0] - 6765.995) > 1e-6) throw new Error('numbered star has no proper motion');
  simbadUp = false;                                // numbered star, SIMBAD gives no motion: never "no match"
  r = await CO.resolve('Lacaille 9352');
  const got = await CO.checkSource(exo, r.pos, 5, 'exo');
  if (got.status !== 'failed') throw new Error('empty planet search reported as ' + got.status);
  numbered = false;
  r = await CO.resolve('Sirius');
  console.log('SIMBAD down:', r.label, r.pos.ra, r.pos.dec);
  if (r.label !== 'Sirius') throw new Error('no built-in fallback');
  await CO.resolve('Vega');                        // marks the last mirror as down
  const t0 = Date.now(); r = await CO.resolve('Altair');
  if (r.label !== 'Altair' || Date.now() - t0 > 3000) throw new Error('slow during a full outage');
  console.log('ok');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
