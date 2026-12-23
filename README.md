# OmniSky — Object Mapping and Identification for the Sky

"Is my object already known?" at https://omnisky.tech. Static page (GitHub Pages) asking SIMBAD, VSX, Gaia, NED, the NASA Exoplanet Archive, the Transient Name Server (through ALeRCE), SkyBoT and SsODNet from the visitor's browser.

- `core.js` lookup logic (no DOM), tested by `node test.js`
- `app.js`, `index.html`, `style.css` the page
- `registry.json` co1–co110 (Messier), built by `build_registry.py`
- `worker.js` numbering service (Cloudflare Worker + D1, free plan); `worker.min.js` is the copy pasted into the dashboard
- `names.json` built-in name index, built by `build_names.js`; `famous.json` built by `build_famous.py`

## Licence and data

The code is under the MIT licence (`LICENSE`). The data files keep the terms of their sources:

- `names.json` is derived from the [HYG database](https://github.com/astronexus/HYG-Database) and [OpenNGC](https://github.com/mattiaverga/OpenNGC), both CC BY-SA 4.0, and is shared under CC BY-SA 4.0. It also lists exoplanets and hosts from the NASA Exoplanet Archive and famous objects with positions from NED and VizieR.
- `registry.json` is built from SIMBAD (CDS, Strasbourg) and follows its terms.

## Citing

Ray, Deepnil (2026). OmniSky: Object Mapping and Identification for the Sky. Zenodo. https://doi.org/10.5281/zenodo.25566565

This DOI always points to the latest version. Version 1.0.0 is https://doi.org/10.5281/zenodo.25566566. See also `CITATION.cff`.
