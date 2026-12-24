"""Epoch-2000 positions for fast-moving stars in the built-in name list.

HYG v4.1 positions are labelled epoch 2000, but for some high proper-motion stars they are not:
Proxima Centauri is 18" off, Kapteyn's Star 17", eps Indi 16", Alpha Centauri 16", 61 Cygni 8".
This writes positions_j2000.json, a map HIP -> [ra, dec] in ICRS at epoch J2000, which
build_names.js applies to the star rows.

Sources, in order of preference:
  1. Gaia EDR3 astrometry (same as DR3) from the Hipparcos-Gaia Catalog of Accelerations
     (Brandt 2021, VizieR J/ApJS/254/42/catalog), propagated from each star's own Gaia epoch.
  2. Hipparcos, the new reduction (van Leeuwen 2007, VizieR I/311/hip2), J2000 positions as
     computed by VizieR (_RAJ2000, _DEJ2000), for stars Gaia lacks, such as the brightest.
Stars in both are compared, and the build stops if they disagree by more than 1".

usage: python3 build_positions.py <hgca.txt> <hip2_j2000.txt>
  hgca.txt:       rows of HIP RA_ICRS DE_ICRS pmRA pmDE EpochRAgaia EpochDEgaia
  hip2_j2000.txt: rows of _RAJ2000 _DEJ2000 HIP
Both were fetched for every star in names.json moving 400 mas/yr or more.
"""
import json, math, sys

def propagate(ra, dec, pmra, pmdec, ep_ra, ep_dec, to=2000.0):
    """Linear propagation; pmra already includes cos(dec). Good to ~0.01" over 16 years."""
    d = dec + pmdec * (to - ep_dec) / 3.6e6
    r = ra + pmra * (to - ep_ra) / 3.6e6 / math.cos(math.radians((dec + d) / 2))
    return r % 360, d

def sep(r1, d1, r2, d2):
    r1, d1, r2, d2 = map(math.radians, (r1, d1, r2, d2))
    x = math.sin((d2 - d1) / 2) ** 2 + math.cos(d1) * math.cos(d2) * math.sin((r2 - r1) / 2) ** 2
    return math.degrees(2 * math.asin(min(1, math.sqrt(x)))) * 3600

def main(hgca_path, hip_path):
    gaia, hip = {}, {}
    t = open(hgca_path).read().split()
    for i in range(0, len(t), 7):
        h, ra, dec, pmra, pmdec, er, ed = t[i:i + 7]
        gaia[h] = propagate(float(ra), float(dec), float(pmra), float(pmdec), float(er), float(ed))
    t = open(hip_path).read().split()
    for i in range(0, len(t), 3):
        ra, dec, h = t[i:i + 3]
        hip[h] = (float(ra), float(dec))
    both = [(sep(*gaia[h], *hip[h]), h) for h in gaia.keys() & hip.keys()]
    if both:
        worst = max(both)
        print('Gaia vs Hipparcos at J2000, %d stars in both: worst %.2f" (HIP %s)' % (len(both), *worst))
        if worst[0] > 1:
            sys.exit('sources disagree by more than 1"')
    out = {h: [round(v, 6) for v in p] for h, p in {**hip, **gaia}.items()}
    json.dump(out, open('positions_j2000.json', 'w'), separators=(',', ':'), sort_keys=True)
    print(len(out), 'positions:', len(gaia), 'from Gaia,', len(out.keys() - gaia.keys()), 'from Hipparcos')

if __name__ == '__main__':
    main(*sys.argv[1:3])
