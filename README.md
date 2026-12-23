# OmniSky — Object Mapping and Identification for the Sky

"Is my object already known?" at https://omnisky.tech. Static page (GitHub Pages) asking SIMBAD, VSX, Gaia DR3 and SkyBoT from the visitor's browser.

- `core.js` lookup logic (no DOM), tested by `node test.js`
- `app.js`, `index.html`, `style.css` the page
- `registry.json` co1–co110 (Messier), built by `build_registry.py`
- `worker.js` numbering service (Cloudflare Worker + D1, free plan); `worker.min.js` is the copy pasted into the dashboard
