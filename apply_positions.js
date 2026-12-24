// node apply_positions.js [names.json] [positions_j2000.json]
// Puts epoch-J2000 positions (from build_positions.py) on every built-in row that carries a HIP number.
const fs = require('fs');
function apply(rows, pos) {
  let n = 0;
  for (const r of rows) {
    const h = r[3].map(k => (k.match(/^hip(\d+)$/) || [])[1]).find(Boolean);
    if (h && pos[h]) { r[1] = pos[h][0]; r[2] = pos[h][1]; n++; }
  }
  return n;
}
if (require.main === module) {
  const [file = 'names.json', posFile = 'positions_j2000.json'] = process.argv.slice(2);
  const rows = JSON.parse(fs.readFileSync(file, 'utf8')), n = apply(rows, JSON.parse(fs.readFileSync(posFile, 'utf8')));
  fs.writeFileSync(file, JSON.stringify(rows));
  console.log(n, 'rows moved to epoch J2000');
}
module.exports = apply;
