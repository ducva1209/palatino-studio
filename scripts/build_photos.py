"""Build the Palatino Studio photo set.

Inputs
  --gp   folder written by the Google Photos harvester: <place-slug>.json + img/<id>.jpg
  --tj   my-travel-journal/public/photos (albums.json + .webp), read only
  --exclude  text file, one photo id per line (# comments), photos to leave out
Outputs (in --out, default site/)
  photos/s/<id>.webp  (long edge 640, phone grid)
  photos/m/<id>.webp  (long edge 1200, grid)
  photos/l/<id>.webp  (long edge 2048, lightbox)
  photos.json         [{id,w,h,date,place,src}] newest first
  report.json         counts for the hand-over
Metadata (EXIF/GPS) is dropped: Pillow does not copy it when saving WebP.
"""
import argparse, json, os, re, sys
from datetime import datetime
from PIL import Image, ImageOps

PLACE_NAMES = {
    'Thành phố Hồ Chí Minh': 'TP. Hồ Chí Minh',
    'Thành phố Huế': 'Huế',
    'Viêng Chăn': 'Viêng Chăn, Lào',
    'Thanaleng': 'Thanaleng, Lào',
    'Udon Thani': 'Udon Thani, Thái Lan',
    'Mi Chai': 'Udon Thani, Thái Lan',
}
# Travel Journal albums whose title is a real place (others are seasons, no place).
TJ_PLACES = {
    '2023-ta-xua': 'Tà Xùa', '2024-02-trang-an': 'Tràng An', '2024-06-ta-so': 'Tà Số',
    '2026-laos': 'Lào', '2026-thai-lan': 'Thái Lan', '2026-tp-hcm': 'TP. Hồ Chí Minh',
}
DRIVE_ALBUMS = {'2023-ta-xua', '2026-laos', '2026-thai-lan', '2026-tp-hcm'}  # Drive Du_lich
LABEL = re.compile(r'(\d{1,2}):(\d{2}):(\d{2})\s+(\d{1,2})\s+thg\s+(\d{1,2})(?:,\s*(\d{4}))?')


def parse_label(label):
    m = LABEL.search(label)
    if not m:
        return None
    hh, mi, ss, d, mo, y = m.groups()
    return datetime(int(y or 2026), int(mo), int(d), int(hh), int(mi), int(ss))


def dhash(im, size=8):
    g = im.convert('L').resize((size + 1, size), Image.LANCZOS)
    px = g.tobytes()
    bits = 0
    for r in range(size):
        for c in range(size):
            bits = (bits << 1) | (px[r * (size + 1) + c] > px[r * (size + 1) + c + 1])
    return bits


def load_excludes(path):
    if not path or not os.path.exists(path):
        return set()
    out = set()
    for line in open(path, encoding='utf-8'):
        line = line.split('#')[0].strip()
        if line:
            out.add(line)
    return out


def safe_id(s):
    return re.sub(r'[^A-Za-z0-9_-]', '_', s)


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap =argparse.ArgumentParser()
    ap.add_argument('--gp', required=True)
    ap.add_argument('--tj', required=True)
    ap.add_argument('--exclude', default='scripts/exclude.txt')
    ap.add_argument('--out', default='site')
    ap.add_argument('--min-side', type=int, default=900)
    args = ap.parse_args()

    excl = load_excludes(args.exclude)
    cands = []  # dict(id, path, date, place, source)

    # Google Photos places
    for fn in sorted(os.listdir(args.gp)):
        if not fn.endswith('.json') or fn == 'ping.json':
            continue
        data = json.load(open(os.path.join(args.gp, fn), encoding='utf-8'))
        if isinstance(data, list):  # first harvest wrote a bare list (Pù Luông)
            data = {'name': 'Pù Luông', 'items': data}
        place = PLACE_NAMES.get(data['name'], data['name'])
        for it in data['items']:
            p = os.path.join(args.gp, 'img', safe_id(it['id']) + '.jpg')
            if not os.path.exists(p):
                continue
            cands.append(dict(id='g' + safe_id(it['id'])[-16:], key=it['id'], path=p,
                              date=parse_label(it['label']), place=place, source='google-photos'))

    # Travel Journal set (Drive Du_lich + earlier Google Photos picks)
    tj = json.load(open(os.path.join(args.tj, 'albums.json'), encoding='utf-8'))
    for al in tj['albums']:
        for ph in al['photos']:
            p = os.path.join(args.tj, ph['src'].replace('/photos/', '', 1))
            d = datetime.fromisoformat(ph['takenAt']) if ph.get('takenAt') else None
            if al['slug'] == '2023-ta-xua':
                d = None  # camera clock was wrong (2010); only the year (folder name) is known
            base = os.path.splitext(os.path.basename(p))[0]
            cands.append(dict(id='t' + safe_id(al['slug'] + '-' + base)[-24:], key=al['slug'] + '/' + base,
                              path=p, date=d, year=al['year'] if d is None else None,
                              place=TJ_PLACES.get(al['slug']), album=al['title'],
                              source='drive' if al['slug'] in DRIVE_ALBUMS else 'google-photos'))

    report = dict(candidates=len(cands), excluded=0, missing=0, low_res=0, duplicates=0)
    kept, hashes = [], []
    for c in cands:
        if c['key'] in excl or c['id'] in excl:
            report['excluded'] += 1
            continue
        try:
            im = ImageOps.exif_transpose(Image.open(c['path']))
            im.load()
        except Exception as e:  # noqa: BLE001
            print('skip unreadable', c['path'], e, file=sys.stderr)
            report['missing'] += 1
            continue
        if min(im.size) < args.min_side and max(im.size) < 1400:
            report['low_res'] += 1
            continue
        h = dhash(im)
        dup = next((k for k, hh in hashes if bin(h ^ hh).count('1') <= 5), None)
        if dup is not None:
            report['duplicates'] += 1
            prev = kept[dup]
            # keep the bigger file; carry over a place name if the kept one lacks it
            if im.size[0] * im.size[1] > prev['im'].size[0] * prev['im'].size[1]:
                c['place'] = c['place'] or prev['place']
                c['date'] = c['date'] or prev['date']
                c['im'] = im
                kept[dup] = c
            else:
                prev['place'] = prev['place'] or c['place']
            continue
        c['im'] = im
        hashes.append((len(kept), h))
        kept.append(c)

    os.makedirs(os.path.join(args.out, 'photos', 'm'), exist_ok=True)
    os.makedirs(os.path.join(args.out, 'photos', 'l'), exist_ok=True)
    os.makedirs(os.path.join(args.out, 'photos', 's'), exist_ok=True)
    out = []
    for c in kept:
        im = c.pop('im').convert('RGB')
        w, h = im.size
        for sub, edge, q in (('l', 2048, 82), ('m', 1200, 78), ('s', 640, 74)):
            dst = os.path.join(args.out, 'photos', sub, c['id'] + '.webp')
            if not os.path.exists(dst):
                cp = im.copy()
                cp.thumbnail((edge, edge), Image.LANCZOS)
                cp.save(dst, 'WEBP', quality=q, method=6)
        s = min(1, 2048 / max(w, h))
        out.append(dict(id=c['id'], w=round(w * s), h=round(h * s),
                        date=c['date'].isoformat() if c['date'] else None, year=c.get('year'),
                        place=c['place'], source=c['source']))
    out.sort(key=lambda x: x['date'] or (f"{x['year']}-00" if x['year'] else ''), reverse=True)
    # remove stale files from earlier runs
    ids = {o['id'] for o in out}
    for sub in ('s', 'm', 'l'):
        d = os.path.join(args.out, 'photos', sub)
        for fn in os.listdir(d):
            if fn[:-5] not in ids:
                os.remove(os.path.join(d, fn))
    json.dump([{k: v for k, v in o.items() if k != 'source' and v is not None} for o in out],
              open(os.path.join(args.out, 'photos.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    report['published'] = len(out)
    report['by_source'] = {s: sum(1 for o in out if o['source'] == s) for s in ('google-photos', 'drive')}
    report['places'] = sorted({o['place'] for o in out if o['place']})
    json.dump(report, open('report.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
