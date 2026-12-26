"""Copy SIMBAD names and positions (ODbL, CDS Strasbourg) into gzip TSV parts on a draft GitHub release.
Resumable: parts already on the release are skipped. One mirror per snapshot, so object ids stay consistent."""
import gzip, json, os, subprocess, sys, time, urllib.parse, urllib.request

MIRRORS = [h + '/simbad/sim-tap/sync' for h in (
    'https://simbad.cfa.harvard.edu', 'https://simbad.idia.ac.za', 'https://simbad.cds.unistra.fr')]
TABLES = {  # name: (id column, step, columns)
    'basic': ('oid', 100000, 'oid,main_id,ra,dec,otype,sp_type,plx_value,pmra,pmdec,rvz_radvel'),
    'ident': ('oidref', 150000, 'oidref,id'),
}
TAG = os.environ.get('TAG', 'simbad-snapshot')
LIMIT = float(os.environ.get('HOURS', '5.3')) * 3600


START = time.time()
MIN_SPLIT = 10000  # narrowest id range worth splitting after a failed request
GOT = {}  # finished ranges, so a requeued part does not fetch them again
CHUNK = 500000  # split any id range holding more rows than this (server limit is 2,000,000)


def late():
    return time.time() - START > LIMIT


def tap(url, adql, tries=6):
    data = urllib.parse.urlencode({'request': 'doQuery', 'lang': 'adql', 'format': 'tsv',
                                   'maxrec': 2000000, 'query': adql}).encode()
    for n in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data, {
                    'User-Agent': 'omnisky-backup (https://omnisky.tech)'}), timeout=600) as r:
                text = r.read().decode('utf-8')
            if text.lstrip().startswith('<') or not text.endswith('\n'):
                raise ValueError('not a complete table')
            return text
        except Exception as e:
            why = e.read()[:300] if hasattr(e, 'read') else ''
            print(f'  {url.split("/")[2]}: {e} {why}', flush=True)
            if n == tries - 1 or late():
                raise
            time.sleep(min(600, 30 * 2 ** n))


def rows(text):
    return text.split('\n')[1:-1]


def fetch(url, cols, table, key, lo, hi):
    """Header line and all rows with lo <= id < hi, checked against count(*)."""
    if (table, lo, hi) in GOT:
        return GOT[table, lo, hi]
    where = f'FROM {table} WHERE {key} >= {lo} AND {key} < {hi}'
    for attempt in range(3):  # SIMBAD is updated live, so a count can change under us
        want = int(rows(tap(url, f'SELECT count(*) {where}', 3))[0])
        if want > CHUNK and hi - lo > 1:
            mid = (lo + hi) // 2
            head, a = fetch(url, cols, table, key, lo, mid)
            return head, a + fetch(url, cols, table, key, mid, hi)[1]
        try:
            text = tap(url, f'SELECT {cols} {where}', 3)
        except Exception:
            if hi - lo <= MIN_SPLIT or late():
                raise
            mid = (lo + hi) // 2
            head, a = fetch(url, cols, table, key, lo, mid)
            return head, a + fetch(url, cols, table, key, mid, hi)[1]
        if len(rows(text)) == want:
            GOT[table, lo, hi] = text.split('\n', 1)[0], rows(text)
            return GOT[table, lo, hi]
        print(f'  {table} {lo}: got {len(rows(text))} rows, expected {want}', flush=True)
        time.sleep(30)
    raise ValueError(f'{table} {lo}: row count never matched')


def gh(*args, check=True):
    return subprocess.run(['gh', *args], check=check, capture_output=True, text=True)


def assets():
    r = gh('release', 'view', TAG, '--json', 'assets,isDraft', check=False)
    if r.returncode:
        if 'release not found' not in r.stderr:
            sys.exit('release view failed: ' + r.stderr)
        gh('release', 'create', TAG, '--draft', '--title', 'SIMBAD snapshot',
           '--notes', 'Data: SIMBAD, CDS Strasbourg, https://simbad.cds.unistra.fr, licence ODbL 1.0.')
        return set()
    d = json.loads(r.stdout)
    if not d['isDraft']:
        sys.exit('release is already public; choose another TAG')
    return {a['name'] for a in d['assets'] if a.get('state', 'uploaded') == 'uploaded'}


def upload(path):
    for n in range(5):
        r = gh('release', 'upload', TAG, path, '--clobber', check=False)
        if not r.returncode:
            return
        print('  upload:', r.stderr.strip(), flush=True)
        time.sleep(30 * (n + 1))
    sys.exit('upload failed')


def pick(done):
    if 'manifest.json' in done:
        gh('release', 'download', TAG, '-p', 'manifest.json', '--clobber')
        return json.load(open('manifest.json'))
    while True:  # every mirror may be down: keep asking until one answers
        for url in MIRRORS:
            try:
                m = {'mirror': url, 'started': time.strftime('%Y-%m-%d'), 'tables': {}}
                for t, (key, step, cols) in TABLES.items():
                    top = int(rows(tap(url, f'SELECT max({key}) FROM {t}', 2))[0])
                    # a release holds at most 1000 files
                    m['tables'][t] = {'max': top, 'step': max(step, top // 400 + 1), 'columns': cols}
            except Exception as e:
                print('skipping', url, e, flush=True)
                continue
            json.dump(m, open('manifest.json', 'w'), indent=1)
            upload('manifest.json')
            return m
        if late():
            sys.exit('no SIMBAD mirror answered')
        time.sleep(600)


def main():
    done = assets()
    m = pick(done)
    url = m['mirror']
    todo = []
    for t, info in m['tables'].items():
        for lo in range(0, info['max'] + 1, info['step']):
            name = f'{t}-{lo:010d}.tsv.gz'
            if name not in done:
                todo.append((name, t, lo, info))
    failed = 0
    while todo and not late():  # failed parts go to the back of the queue
        name, t, lo, info = todo.pop(0)
        try:
            head, body = fetch(url, info['columns'], t, TABLES[t][0], lo, lo + info['step'])
        except Exception as e:
            print(name, 'failed:', e, flush=True)
            todo.append((name, t, lo, info))
            failed += 1
            if failed >= 3:  # the mirror is struggling: give it a rest
                time.sleep(600)
                failed = 0
            continue
        failed = 0
        with gzip.open(name, 'wt', encoding='utf-8') as f:
            f.write('\n'.join([head, *body]) + '\n')
        upload(name)
        os.remove(name)
        print(f'{name}: {len(body)} rows', flush=True)
        time.sleep(1)
    print('parts still missing:', len(todo))
    if todo:
        sys.exit(1)


if __name__ == '__main__':
    main()
