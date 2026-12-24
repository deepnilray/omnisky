// mocked network: TNS answering "429" is waited out and retried, not reported as "no match"
const path = require('path');
let calls = 0, refuseFirst = 2;
global.fetch = async (url, opts) => {
  calls++;
  const ok = b => ({ ok: true, status: 200, text: async () => b });
  if (refuseFirst-- > 0) return ok(JSON.stringify({ id_code: 429 }));
  return ok(JSON.stringify({ id_code: 200, id_message: 'OK' }));
};
global.window = undefined;
const real = global.setTimeout; global.setTimeout = (f, ms) => real(f, Math.min(ms, 5));   // skip the waits
const CO = require(path.join(__dirname, 'core.js'));
const a = require('assert');
(async () => {
  const tns = CO.SOURCES.find(s => s[2] === 'tns');
  let r = await CO.checkSource(tns[1], { ra: 10, dec: 10, jd: null }, 5, 'tns');
  a.strictEqual(r.status, 'none', JSON.stringify(r)); a.strictEqual(calls, 3);
  console.log('two refusals, then an answer:', r.status, 'after', calls, 'calls');
  refuseFirst = 9; calls = 0;
  r = await CO.checkSource(tns[1], { ra: 11, dec: 10, jd: null }, 5, 'tns');
  a.strictEqual(r.status, 'failed'); a.strictEqual(calls, 3);
  console.log('refused every time        :', r.status, '-', r.note);
  console.log('ok');
})().catch(e => { console.error(e); process.exit(1); });
