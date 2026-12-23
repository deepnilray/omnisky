# Builds registry.json: co1..co110 = M1..M110, with every name SIMBAD links to each.
import json, urllib.request, urllib.parse, re
ids = ",".join("'M %d'" % n for n in range(1, 111))
q = ("SELECT k.id, b.oid, b.main_id, b.otype, b.ra, b.dec, i.id FROM ident AS k "
     "JOIN basic AS b ON b.oid=k.oidref JOIN ident AS i ON i.oidref=k.oidref WHERE k.id IN (%s)" % ids)
data = urllib.parse.urlencode(dict(request="doQuery", lang="adql", format="json", maxrec=100000, query=q)).encode()
rows = json.load(urllib.request.urlopen("https://simbad.idia.ac.za/simbad/sim-tap/sync", data, timeout=120))["data"]
reg = {}
for key, oid, main, otype, ra, dec, name in rows:
    n = int(re.sub(r"\D", "", key))
    e = reg.setdefault(n, {"co": n, "name": main, "type": otype, "ra": ra, "dec": dec, "oid": oid, "names": set()})
    e["names"].add(re.sub(r"\s+", " ", name))
out = [dict(reg[n], names=sorted(reg[n]["names"])) for n in sorted(reg)]
oids = [e.pop("oid") for e in out]
print("entries", len(out), "missing", sorted(set(range(1, 111)) - set(reg)), "shared objects", len(oids) - len(set(oids)))
print("no position", [e["co"] for e in out if e["ra"] is None])
for n in (1, 13, 31, 40, 42, 45, 73, 102, 110):
    e = reg.get(n)
    if e: print(n, e["name"], e["type"], e["ra"], e["dec"], len(e["names"]))
json.dump(out, open("registry.json", "w"), separators=(",", ":"), ensure_ascii=False)
