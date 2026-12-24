// node apply_positions.js [names.json] [positions_j2000.json]
// Puts epoch-J2000 positions on built-in rows: by HIP number (positions_j2000.json, from build_positions.py),
// and by name for planets and hosts without one (positions_hosts_j2000.json: SIMBAD ra/dec of the star moving
// over 400 mas/yr whose position at 2015.5 or 2016 lies within 2" of the row; queried 24 Dec 2026).
const fs = require('fs');
function apply(rows, pos) {
  let n = 0;
  const moved = new Map();                 // a host's old position -> its new one
  for (const r of rows) {
    const h = r[3].map(k => (k.match(/^hip(\d+)$/) || [])[1]).find(Boolean);
    const to = (h && pos[h]) || pos[r[3][0]];       // by HIP number, or by name for hosts without one
    if (!to || (r[1] === to[0] && r[2] === to[1])) continue;
    moved.set(r[1] + ' ' + r[2], to); r[1] = to[0]; r[2] = to[1]; n++;
  }
  // planet rows carry no HIP number but share their host's old position
  for (const r of rows) {
    const p = moved.get(r[1] + ' ' + r[2]);
    if (p) { r[1] = p[0]; r[2] = p[1]; n++; }
  }
  return n;
}
if (require.main === module) {
  const [file = 'names.json', posFile = 'positions_j2000.json'] = process.argv.slice(2);
  const rows = JSON.parse(fs.readFileSync(file, 'utf8')), n = apply(rows, Object.assign(JSON.parse(fs.readFileSync(posFile, 'utf8')), JSON.parse(fs.readFileSync('positions_hosts_j2000.json', 'utf8'))));
  fs.writeFileSync(file, JSON.stringify(rows));
  console.log(n, 'rows moved to epoch J2000');
}
module.exports = apply;
