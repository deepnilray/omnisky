// mocked network: the added VizieR archives match, stay silent when empty, and report a failure
// (never "no match") when VizieR does not answer
const path = require('path'), dir = __dirname;
let vizUp = true;
const TSV = (cols, rows) => '#INFO mock\n#RESOURCE=mock\n' + cols.join('\t') + '\n' + cols.map(() => '---').join('\t') + '\n' + rows.map(r => r.join('\t')).join('\n') + '\n';
global.fetch = async (url) => {
  const u = new URL(String(url)), ok = body => ({ ok: true, status: 200, text: async () => body });
  if (!u.pathname.includes('asu-tsv')) throw new TypeError('Failed to fetch');
  if (!vizUp) throw new TypeError('Failed to fetch');
  const src = u.searchParams.get('-source'), c = u.searchParams.get('-c');
  const cols = ['_RAJ2000', '_DEJ2000'].concat((u.searchParams.get('-out') || 'Name').split(','));
  const fill = (ra, dec) => [ra, dec].concat(cols.slice(2).map(k => ({ WDJname: 'WDJ021409.34-121202.14', Pwd: '0.999', TeffH: '30314.6', MassH: '1.246', PSRJ: 'J0534+2200', P0: '0.0333924123', DM: '56.791', Name: 'SS Cyg', CRTS: 'J000020.4+103118', IAUName: '1eRASS J002937.2-310209', MLFlux1: '1.55e-12' }[k] || '')));
  if (c === '33.5389110 -12.2005940') return ok(TSV(cols, src === 'J/MNRAS/508/3877/maincat' ? [fill('33.53891147', '-12.20059448')] : []));
  if (c === '10.0000000 +10.0000000') return ok(TSV(cols, []));
  // canary positions (and anything else) answer with one row at the asked position
  const [ra, dec] = c.split(' ');
  return ok(TSV(cols, [fill(ra, dec)]));
};
global.window = undefined;
const CO = require(path.join(dir, 'core.js'));
const a = require('assert');
(async () => {
  const pick = id => CO.SOURCES.find(s => s[2] === id);
  const wd = pick('wd'), psr = pick('psr');
  let r = await CO.checkSource(wd[1], { ra: 33.538911, dec: -12.200594, jd: null }, 5, 'wd');
  a.strictEqual(r.status, 'match', JSON.stringify(r)); a(r.hits[0].sep < 0.1); a(/P\(WD\)=0.999/.test(r.hits[0].info));
  console.log('white dwarf J0214-1212:', r.hits[0].name, r.hits[0].info);
  r = await CO.checkSource(psr[1], { ra: 33.538911, dec: -12.200594, jd: null }, 5, 'psr');
  a.strictEqual(r.status, 'none'); console.log('pulsar at J0214-1212  :', r.status);
  r = await CO.checkSource(psr[1], { ra: 10, dec: 10, jd: null }, 5, 'psr');
  a.strictEqual(r.status, 'none');
  vizUp = false;
  // canaries are already proven, so the real query is what fails here
  r = await CO.checkSource(pick('erass')[1], { ra: 10, dec: 10, jd: null }, 5, 'erass');
  a.strictEqual(r.status, 'failed'); console.log('VizieR down          :', r.status, '-', r.note);
  console.log('ok');
})().catch(e => { console.error(e); process.exit(1); });
