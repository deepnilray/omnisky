# OmniSky: Object Mapping and Identification for the Sky

**Is my object already known?** OmniSky answers with one check across 19 archives, for up to 200 names, IDs or sky positions at once.

**Live:** https://omnisky.tech

![OmniSky checking SN 2011fe](docs/screenshot.png)

## Try it

- [SN 2011fe](https://omnisky.tech/?q=SN%202011fe): a supernova, found in SIMBAD, VSX, TNS and NED
- [Proxima Centauri](https://omnisky.tech/?q=Proxima%20Centauri): a fast-moving star, matched after correcting for its motion
- [`83.82208 -5.39111 2026-12-01T18:30`](https://omnisky.tech/?q=83.82208%20-5.39111%202026-12-01T18%3A30): a position with a time, so known asteroids there are checked too

Each result gives a verdict (for example "Known variable + In SIMBAD", "Only in Gaia" or "No match"), every match with its distance, links to each archive's own page, and a CSV report. The [documentation](https://omnisky.tech/help.html) explains every input, verdict and limit.

"No match" does not prove that an object is new: check TNS, the Minor Planet Center and the literature before you claim it.

## What it checks

| Archive | What it holds |
|---|---|
| SIMBAD | Objects beyond the Solar System, with all their names |
| VSX (AAVSO) | Variable stars |
| Gaia DR3 and Gaia DR4 | Star positions, motions and brightness |
| SkyBoT (IMCCE) | Asteroids and comets at a position and time |
| Transient Name Server (via ALeRCE) | Reported transients and supernovae |
| ATLAS variables (Heinze et al. 2018), ZTF variables (Chen et al. 2020) | Periodic variable catalogues |
| ZTF alerts (ALeRCE) | Objects with ZTF alerts |
| NED | Extragalactic objects |
| NASA Exoplanet Archive | Confirmed planets and their host stars |
| Gaia EDR3 white dwarfs (Gentile Fusillo et al. 2021) | High-confidence white dwarf candidates |
| ATNF Pulsar Catalogue | Known pulsars |
| Ritter & Kolb catalogue | Cataclysmic variables and X-ray binaries |
| Catalina periodic variables (Drake et al. 2014) | Periodic variable catalogue |
| eROSITA eRASS1 (Merloni et al. 2024) | X-ray sources, western Galactic hemisphere |
| Pan-STARRS DR2, AllWISE, TESS Input Catalog | Source lists, shown for information |

Names are resolved through SIMBAD, NED, SsODNet, VSX and a built-in list of about 40,000 stars, deep-sky objects and planets that still works when the archives are down. Queries go straight from your browser to the archives; NED, the Exoplanet Archive and Gaia DR4 pass through a small Cloudflare relay that stores nothing.

## Citing

Ray, Deepnil (2026). *OmniSky: Object Mapping and Identification for the Sky*. Zenodo. https://doi.org/10.5281/zenodo.25566565

This DOI always points to the latest version; version 1.0.0 is https://doi.org/10.5281/zenodo.25566566. See also `CITATION.cff`. If a result goes into a paper, also cite the archive it came from (see [Data and citing](https://omnisky.tech/help.html#data)).

## Licence and data credits

The code is under the MIT licence (`LICENSE`). The data files keep the terms of their sources:

- `names.json` is derived from the [HYG database](https://github.com/astronexus/HYG-Database) and [OpenNGC](https://github.com/mattiaverga/OpenNGC), both CC BY-SA 4.0, and is shared under CC BY-SA 4.0. It also lists exoplanets and hosts from the NASA Exoplanet Archive and famous objects with positions from NED and VizieR.
- Positions of the 465 fastest-moving stars in `names.json` come from Gaia EDR3 via the Hipparcos-Gaia Catalog of Accelerations (Brandt 2021, ApJS 254, 42) and from Hipparcos, the new reduction (van Leeuwen 2007, A&A 474, 653), both through VizieR (CDS). The inputs are in `data/`.
- `registry.json` is built from SIMBAD (CDS, Strasbourg) and follows its terms.

SIMBAD and VizieR: CDS, Strasbourg. VSX: AAVSO. Gaia: ESA/Gaia/DPAC. SkyBoT and SsODNet: IMCCE. NED and the Exoplanet Archive: NASA/IPAC. ZTF alerts and TNS search: ALeRCE; transient data: IAU Transient Name Server. OmniSky is free and independent of these services.

## For developers

A static site (GitHub Pages) with no build step.

- `core.js`: lookup logic, no DOM; tested by `node test.js` and `node test_resolve.js`
- `app.js`, `index.html`, `style.css`, `help.html`: the page
- `names.js`, `names.json`: built-in name index, built by `build_names.js`; `famous.json` by `build_famous.py`
- `build_positions.py`, `apply_positions.js`: epoch-J2000 positions for fast-moving stars
- `registry.json`: co1 to co110 (Messier), built by `build_registry.py`
- `worker.js`: numbering service and relay (Cloudflare Worker + D1); `worker.min.js` is the copy pasted into the dashboard
- `tools/make_card.py`: makes `social-card.png`
