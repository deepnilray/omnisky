// Built-in name index: stars (HYG) and deep-sky objects (OpenNGC). Works with every archive down.
(function (g) {
'use strict';
const CONS = 'andromedae:and antliae:ant apodis:aps aquarii:aqr aquilae:aql arae:ara arietis:ari aurigae:aur bootis:boo boötis:boo caeli:cae camelopardalis:cam cancri:cnc canumvenaticorum:cvn canismajoris:cma canisminoris:cmi capricorni:cap carinae:car cassiopeiae:cas centauri:cen cephei:cep ceti:cet chamaeleontis:cha circini:cir columbae:col comaeberenices:com coronaeaustralis:cra coronaeborealis:crb corvi:crv crateris:crt crucis:cru cygni:cyg delphini:del doradus:dor draconis:dra equulei:equ eridani:eri fornacis:for geminorum:gem gruis:gru herculis:her horologii:hor hydrae:hya hydri:hyi indi:ind lacertae:lac leonis:leo leonisminoris:lmi leporis:lep librae:lib lupi:lup lyncis:lyn lyrae:lyr mensae:men microscopii:mic monocerotis:mon muscae:mus normae:nor octantis:oct ophiuchi:oph orionis:ori pavonis:pav pegasi:peg persei:per phoenicis:phe pictoris:pic piscium:psc piscisaustrini:psa puppis:pup pyxidis:pyx reticuli:ret sagittae:sge sagittarii:sgr scorpii:sco sculptoris:scl scuti:sct serpentis:ser sextantis:sex tauri:tau telescopii:tel trianguli:tri trianguliaustralis:tra tucanae:tuc ursaemajoris:uma ursaeminoris:umi velorum:vel virginis:vir volantis:vol vulpeculae:vul'
  .split(' ').map(p => p.split(':')).sort((a, b) => b[0].length - a[0].length);
const GREEK = { alpha: 'alp', alf: 'alp', 'α': 'alp', beta: 'bet', 'β': 'bet', gamma: 'gam', 'γ': 'gam', delta: 'del', 'δ': 'del', epsilon: 'eps', 'ε': 'eps', zeta: 'zet', 'ζ': 'zet', 'η': 'eta', theta: 'the', tet: 'the', 'θ': 'the', iota: 'iot', 'ι': 'iot', kappa: 'kap', 'κ': 'kap', lambda: 'lam', 'λ': 'lam', 'mu.': 'mu', 'μ': 'mu', 'nu.': 'nu', 'ν': 'nu', ksi: 'xi', 'ξ': 'xi', omicron: 'omi', 'ο': 'omi', 'π': 'pi', 'ρ': 'rho', sigma: 'sig', 'σ': 'sig', 'τ': 'tau', upsilon: 'ups', 'υ': 'ups', 'φ': 'phi', 'χ': 'chi', 'ψ': 'psi', omega: 'ome', 'ω': 'ome' };
function norm(s) {
  let t = String(s).toLowerCase().trim().replace(/\s+/g, ' ').replace(/^(name|\*|v\*) /, '');
  // greek letter only when it names a star: "alpha Lyrae", not "Omega Nebula"
  const m = t.match(/^(\S+?)[ -]?(\d?) (.+)$/);
  if (m) {
    let con = m[3].replace(/ /g, '');
    for (const [long, ab] of CONS) if (con.startsWith(long)) { con = ab + con.slice(long.length); break; }
    const isCon = CONS.some(c => con.startsWith(c[1]));
    if (isCon) t = (GREEK[m[1]] || m[1]) + m[2] + con;
    else t = m[1] + (m[2] ? ' ' + m[2] : '') + ' ' + m[3];
  }
  t = t.replace(/[\s_'’-]/g, '');
  return t.replace(/^messier(?=\d)/, 'm').replace(/^(m|ngc|ic|hd|hip|hr|gj)0+(?=\d)/, '$1').replace(/^gl(?=\d)/, 'gj');
}
let map = null, rows = [];
function load(list) {
  rows = list; map = new Map();
  list.forEach((r, i) => r[3].forEach(k => { if (!map.has(k)) map.set(k, i); }));
}
function find(text) {
  if (!map) return null;
  const i = map.get(norm(text));
  if (i === undefined) return null;
  const [label, ra, dec] = rows[i];
  const part = String(text).trim().match(/[ \d]([A-D])$/);      // capital letter: a companion star
  if (part && / [b-i]$/.test(label)) return null;
  return { label, ra, dec };
}
// closest listed names to a misspelt one (at most two letters wrong)
function distance(a, b) {
  let prev = null, row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(row[j] + 1, cur[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev[j - 2] + 1);   // swapped letters
    }
    prev = row; row = cur;
  }
  return row[b.length];
}
function suggest(text) {
  const k = norm(text);
  if (!map || k.length < 5 || /\d{2}/.test(k)) return [];   // catalogue numbers one digit apart are different objects
  const best = [], limit = k.length < 7 ? 1 : 2;
  for (const [key, i] of map) {
    if (Math.abs(key.length - k.length) > limit || /\d{2}/.test(key)) continue;
    const d = distance(k, key);
    if (d && d <= limit) best.push([d, rows[i][0]]);
  }
  return [...new Set(best.sort((a, b) => a[0] - b[0]).map(x => x[1]))].slice(0, 3);
}
g.NAMES = { norm, load, find, suggest, ready: () => !!map };
if (typeof module !== 'undefined') module.exports = g.NAMES;
})(typeof window !== 'undefined' ? window : globalThis);
