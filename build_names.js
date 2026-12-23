// node build_names.js <hygdata_v41.csv> <OpenNGC/database_files>  ->  names.json
const fs = require('fs'), N = require('./names.js');
const [hyg, ongc] = process.argv.slice(2);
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
const EXTRA = { NGC0104: ['47 Tuc', '47 Tucanae'], NGC5139: ['Omega Centauri', 'Omega Cen'], NGC1952: ['Crab Nebula'], NGC0292: ['SMC', 'Small Magellanic Cloud'], ESO056_115: ['LMC', 'Large Magellanic Cloud'], 'ESO056-115': ['LMC', 'Large Magellanic Cloud'] };
const sx = (v, h) => { const p = v.replace(/^[+-]/, '').split(':').map(Number); const x = p[0] + p[1] / 60 + p[2] / 3600; return (v.startsWith('-') ? -x : x) * (h ? 15 : 1); };
for (const f of ['NGC.csv', 'addendum.csv']) for (const o of table(ongc + '/' + f, ';')) {
  if (!o.RA || /^(Dup|NonEx)$/.test(o.Type)) continue;
  const cat = o.Name.replace(/^(NGC|IC)0*(\d)/, '$1 $2'), m = o.M ? 'M' + +o.M : '', common = (o['Common names'] || '').split(',').map(x => x.trim()).filter(Boolean);
  const names = [o.Name, cat, m, ...common, ...common.map(c => c.replace(/^the /i, '')), ...(EXTRA[o.Name] || [])];
  add([m || cat, common[0]].filter(Boolean).join(' · '), sx(o.RA, true), sx(o.Dec), names);
}
fs.writeFileSync('names.json', JSON.stringify(out));
console.log(out.length, 'objects');
