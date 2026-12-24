// mocked network: does a built-in star now take SIMBAD's position, and fall back when SIMBAD is down?
const fs = require('fs'), path = require('path'), dir = __dirname;
let simbadUp = true;
global.fetch = async (url, opts) => {
  const u = String(url), ok = (body, status = 200) => ({ ok: status < 400, status, text: async () => body });
  if (u.startsWith('names.json')) return ok(fs.readFileSync(path.join(dir, 'names.json'), 'utf8'));
  if (u.includes('workers.dev')) return ok('{"error":"not numbered"}', 404);
  if (u.includes('sim-tap')) {
    if (!simbadUp) throw new TypeError('Failed to fetch');
    const q = opts.body.get('query');
    if (/FROM ident AS i JOIN/.test(q)) return ok(JSON.stringify({ metadata: [{ name: 'id' }], data: [['NAME Proxima Centauri'], ['V* V645 Cen']] }));
    return ok(JSON.stringify({ metadata: [{ name: 'main_id' }, { name: 'ra' }, { name: 'dec' }], data: [['NAME Proxima Centauri', 217.42895, -62.67949]] }));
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
  simbadUp = false;
  r = await CO.resolve('Sirius');
  console.log('SIMBAD down:', r.label, r.pos.ra, r.pos.dec);
  if (r.label !== 'Sirius') throw new Error('no built-in fallback');
  await CO.resolve('Vega');                        // marks the last mirror as down
  const t0 = Date.now(); r = await CO.resolve('Altair');
  if (r.label !== 'Altair' || Date.now() - t0 > 3000) throw new Error('slow during a full outage');
  console.log('ok');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
