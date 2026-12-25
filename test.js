const CO=require('./core.js'), a=require('assert');
a.strictEqual(CO.parsePosition('279.23473 38.78369').ra,279.23473);
a(Math.abs(CO.parsePosition('18:36:56.3 +38:47:01').ra-279.2346)<1e-3);
a(CO.parsePosition('10 20 2026-12-01T18:30').jd>2461000);
a.strictEqual(CO.parsePosition('Vega'),null); a.strictEqual(CO.parsePosition('400 0'),null);
const id='2097994370969520640'; a.strictEqual(CO.parseCo(CO.coFromGaia(id)).gaia,id);
a.strictEqual(CO.parseCo('coA-433').asteroid,'433');
a.throws(()=>CO.parseTSV('<html>busy</html>'));
const none=[{status:'none'},{status:'failed'},{status:'none'},{status:'none'}];
a.strictEqual(CO.verdict(none),'Incomplete: retry (VSX did not answer)');
a(CO.parsePosition('05h35m17s -05d23m28s')); a.strictEqual(CO.parsePosition('10 20 2026-12-01 18:30').timed,true);
a.strictEqual(CO.parsePosition('10 20 2026-12-01').timed,false);
const near=(x,y,t)=>a(Math.abs(x-y)<t,x+' '+y);
let q=CO.parsePosition('l=0 b=0'); near(q.ra,266.405,0.01); near(q.dec,-28.936,0.01);
q=CO.fromJName('2MASS J18365633+3847012'); near(q.ra,279.23471,1e-4); near(q.dec,38.78367,1e-4);
q=CO.fromJName('SDSS J123456.78-012345.6'); near(q.ra,188.73658,1e-4); near(q.dec,-1.39600,1e-4);
a.strictEqual(CO.fromJName('PSR J0534+2200'),null); near(CO.fromJName('J183656.33+384701.2').ra,279.23471,1e-4); a.strictEqual(CO.fromJName('Vega'),null);
a.strictEqual(CO.parsePosition('10 20 2026-02-30 12:00'),null); a.strictEqual(CO.parsePosition('10 20 2025-02-29'),null); a(CO.parsePosition('10 20 2028-02-29'));
a.strictEqual(CO.parseCo('Cogshall'),null);
const N=require('./names.js'); N.load(require('./names.json'));
a.strictEqual(N.find('HD 189733 B'),null); a(N.find('HD 189733 b')); a(N.find('HD 189733'));
// verdict: distance shown past 1", no asteroid note for names
const m=(sep)=>({status:'match',hits:[{sep}],host:'x'}), no={status:'none'}, sk={status:'skipped',note:''};
a.strictEqual(CO.verdict([no,m(4.4),no,sk,no],5,{named:true}),'Known variable 4.4″ away');
a.strictEqual(CO.verdict([m(0.3),no,no,sk,no],5,{named:true}),'In SIMBAD');
a.strictEqual(CO.verdict([m(0.3),no,no,sk,no],5),'In SIMBAD (asteroids not checked)');
// built-in positions of fast-moving stars are at epoch J2000 (Gaia DR3/Hipparcos), within 1" of SIMBAD
const sep=(p,ra,dec)=>CO.sepArcsec(p.ra,p.dec,ra,dec);
a(sep(N.find('Proxima Centauri'),217.42895,-62.67949)<1); a(sep(N.find("Kapteyn's Star"),77.91909,-45.01841)<1);
a(sep(N.find('Lacaille 9352'),346.46678,-35.85308)<1); a(sep(N.find('Alpha Centauri'),219.90206,-60.83399)<1);
a(sep(N.find('Proxima Cen b'),217.42886,-62.67949)<1); a(sep(N.find('Barnard b'),269.45208,4.69339)<1);
// Gaia's variability flag and ASAS-SN count towards the verdict
const gv={status:'match',hits:[{sep:0.2,variable:true}],host:'x'}, ten=Array(10).fill({status:'none'});
a.strictEqual(CO.verdict([no,no,gv,sk,no],5,{named:true}),'Variable in Gaia DR3');
a.strictEqual(CO.verdict([no,no,m(0.2),sk,no,...ten.slice(0,9),m(0.4)],5,{named:true}),'In ATLAS/ZTF/ASAS-SN variable lists');
a.strictEqual(CO.SOURCES[14][0],'ASAS-SN variables');
a.strictEqual(CO.web('simbad'),'https://simbad.cfa.harvard.edu'); a.strictEqual(CO.web('vizier'),'https://vizier.cfa.harvard.edu');
// switched-off archives are named and never read as a full check
const o={status:'off'}, all=Array.from({length:22},()=>({status:'none'}));
a.strictEqual(CO.verdict(Object.assign([...all],{0:o}),5,{named:true}),'No match in the archives checked (not checked: SIMBAD)');
a.strictEqual(CO.verdict(all.map(()=>o),5,{named:true}),'No verdict: only background catalogues were checked');
a.strictEqual(CO.verdict(Object.assign([...all],{15:o}),5,{named:true}),'No match');
console.log('ok');
