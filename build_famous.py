# python3 -I build_famous.py > famous.json : positions come from NED or VizieR, only the name list is chosen by hand
import json, subprocess, sys, urllib.parse
def ned(n):
    r = subprocess.run(['curl', '-s', '--max-time', '40', '-H', 'Content-Type: application/json', '-d', json.dumps({'name': {'v': n}}), 'https://ned.ipac.caltech.edu/srs/ObjectLookup'], capture_output=True, text=True).stdout
    j = json.loads(r); q = (j.get('Preferred') or {}).get('Position') or {}
    return (q.get('RA'), q.get('Dec')) if j.get('ResultCode') == 3 and q else None
def viz(source, key, val):
    u = 'https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?' + urllib.parse.urlencode({'-source': source, key: val, '-out': key, '-out.add': '_RAJ,_DEJ'})
    r = subprocess.run(['curl', '-s', '--max-time', '60', u], capture_output=True, text=True).stdout
    L = [l for l in r.splitlines() if l.strip() and not l.startswith('#')]
    return (float(L[3].split('\t')[0]), float(L[3].split('\t')[1])) if len(L) > 3 else None
# label, how to find it, other names
WANT = [('Crab Pulsar', ned, ['PSR B0531+21', 'PSR J0534+2200']), ('Vela Pulsar', ned, ['PSR B0833-45', 'PSR J0835-4510']),
    ('Sgr A*', ned, ['Sagittarius A*']), ('Cyg X-1', ned, ['Cygnus X-1']), ('Sco X-1', ned, ['Scorpius X-1']), ('Her X-1', ned, []), ('Vela X-1', ned, []),
    ('SS 433', ned, []), ('GRS 1915+105', ned, []), ('Cas A', ned, ['Cassiopeia A']), ('Cygnus A', ned, ['Cyg A']), ('Centaurus A', ned, ['Cen A']),
    ('Eta Carinae', ned, ['eta Car']), ('TON 618', ned, []), ('BL Lac', ned, []), ('Markarian 421', ned, ['Mrk 421']), ('Markarian 501', ned, ['Mrk 501']),
    ('3C 273', ned, []), ('3C 279', ned, []), ('OJ 287', ned, []), ('AT 2017gfo', ned, ['GW170817', 'SSS17a', 'Kilonova']), ('GRB 221009A', ned, ['BOAT']),
    ('FRB 121102', ned, ['FRB 20121102A']), ('GW150914', ned, []), ('M87', ned, ['M87*', 'Virgo A', '3C 274']), ('Arp 220', ned, []), ('Cygnus X-3', ned, ['Cyg X-3']),
    ('PSR B1919+21', lambda n: viz('B/psr/psr', 'PSRJ', 'J1921+2153'), ['PSR J1921+2153', 'LGM-1', 'CP 1919']),
    ('KIC 8462852', lambda n: viz('V/133/kic', 'KIC', '8462852'), ["Tabby's Star", "Boyajian's Star"]),
    ('HD 101065', lambda n: viz('I/239/hip_main', 'HD', '101065'), ["Przybylski's Star"])]
out = []
for label, how, alias in WANT:
    p = how(label)
    if p: out.append([label, p[0], p[1], alias])
    else: print('not found:', label, file=sys.stderr)
print(json.dumps(out, indent=0))
