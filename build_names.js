// node build_names.js <hygdata_v41.csv> <OpenNGC/database_files>  ->  names.json
const fs = require('fs'), N = require('./names.js');
const [hyg, ongc, exo] = process.argv.slice(2);
const split = (line, d) => { const out = []; let c = '', q = false; for (const ch of line) { if (ch === '"') q = !q; else if (ch === d && !q) { out.push(c); c = ''; } else c += ch; } out.push(c); return out; };
const table = (file, d) => { const L = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean), h = split(L.shift(), d); return L.map(l => Object.fromEntries(split(l, d).map((v, i) => [h[i], v]))); };
const out = [], add = (label, ra, dec, names) => { const keys = [...new Set(names.filter(Boolean).map(N.norm))].filter(Boolean); if (keys.length) out.push([label, +ra.toFixed(6), +dec.toFixed(6), keys]); };
// brightest first, so a shared name goes to the brighter star
for (const s of table(hyg, ',').filter(s => s.proper !== 'Sol').sort((a, b) => a.mag - b.mag)) {
  if (!(s.proper || s.bayer || s.flam || +s.mag <= 7 || (+s.dist > 0 && +s.dist <= 10))) continue;
  const bayer = s.bayer && s.con ? s.bayer.replace('-', '') + ' ' + s.con : '', plain = s.bayer && s.con && /-1$/.test(s.bayer) ? s.bayer.replace('-1', '') + ' ' + s.con : '';
  const flam = s.flam && s.con ? s.flam + ' ' + s.con : '';
  const gl = s.gl ? s.gl.replace(/^(Gl|GJ)\s*/, 'GJ ') : '';
  const names = [s.proper, bayer, plain, flam, s.hd && 'HD ' + s.hd, s.hip && 'HIP ' + s.hip, s.hr && 'HR ' + s.hr, gl];
  const label = s.proper || bayer.replace(/(\D)(\d) /, '$1$2 ') || flam || (s.hd && 'HD ' + s.hd) || (s.hip && 'HIP ' + s.hip) || gl;
  if (label) add(label, s.ra * 15, +s.dec, names);
}
const EXTRA = { NGC0224: ['Andromeda'], NGC0104: ['47 Tuc', '47 Tucanae'], NGC5139: ['Omega Centauri', 'Omega Cen'], NGC1952: ['Crab Nebula'], NGC0292: ['SMC', 'Small Magellanic Cloud'], ESO056_115: ['LMC', 'Large Magellanic Cloud'], 'ESO056-115': ['LMC', 'Large Magellanic Cloud'] };
const sx = (v, h) => { const p = v.replace(/^[+-]/, '').split(':').map(Number); const x = p[0] + p[1] / 60 + p[2] / 3600; return (v.startsWith('-') ? -x : x) * (h ? 15 : 1); };
for (const f of ['NGC.csv', 'addendum.csv']) for (const o of table(ongc + '/' + f, ';')) {
  if (!o.RA || /^(Dup|NonEx)$/.test(o.Type)) continue;
  const cat = o.Name.replace(/^(NGC|IC)0*(\d)/, '$1 $2'), m = o.M ? 'M' + +o.M : '', common = (o['Common names'] || '').split(',').map(x => x.trim()).filter(Boolean);
  const names = [o.Name, cat, m, ...common, ...common.map(c => c.replace(/^the /i, '')), ...(EXTRA[o.Name] || [])];
  add([m || cat, common[0]].filter(Boolean).join(' · '), sx(o.RA, true), sx(o.Dec), names);
}
// hard names with positions from NED or VizieR (famous.json, made by build_famous.py)
for (const [label, ra, dec, alias] of require('./famous.json')) add(label, ra, dec, [label, ...alias]);
// every confirmed planet and its host (NASA Exoplanet Archive, pscomppars CSV)
const hosts = new Map();
for (const p of table(exo, ',')) {
  if (!p.ra || !p.dec) continue;
  add(p.pl_name, +p.ra, +p.dec, [p.pl_name]);
  if (!hosts.has(p.hostname)) hosts.set(p.hostname, p);
}
for (const [h, p] of hosts) add(h, +p.ra, +p.dec, [h, p.hd_name, p.hip_name, p.tic_id]);
// fast-moving stars: epoch-J2000 positions from Gaia and Hipparcos (build_positions.py)
if (fs.existsSync('positions_j2000.json')) console.log(require('./apply_positions.js')(out, Object.assign(JSON.parse(fs.readFileSync('positions_j2000.json', 'utf8')), JSON.parse(fs.readFileSync('positions_hosts_j2000.json', 'utf8')))), 'rows moved to epoch J2000');
fs.writeFileSync('names.json', JSON.stringify(out));
console.log(out.length, 'objects');
