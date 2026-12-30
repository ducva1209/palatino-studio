"""Contact sheets for curating harvested photos: one JPEG per place, tiles labelled with a short index.
Writes <out>/<place>.jpg and <out>/<place>.txt (index -> photo id)."""
import json, os, sys
from PIL import Image, ImageDraw, ImageOps

gp, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
T = 220
for fn in sorted(os.listdir(gp)):
    if not fn.endswith('.json') or fn == 'ping.json':
        continue
    data = json.load(open(os.path.join(gp, fn), encoding='utf-8'))
    items = data if isinstance(data, list) else data['items']
    files = [(it['id'], os.path.join(gp, 'img', it['id'] + '.jpg')) for it in items]
    files = [f for f in files if os.path.exists(f[1])]
    if not files:
        continue
    cols = 8
    rows = (len(files) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * T, rows * T), 'white')
    d = ImageDraw.Draw(sheet)
    lines = []
    for k, (pid, p) in enumerate(files):
        im = ImageOps.exif_transpose(Image.open(p)).convert('RGB')
        im.thumbnail((T - 6, T - 22))
        x, y = (k % cols) * T, (k // cols) * T
        sheet.paste(im, (x + 3, y + 20))
        d.rectangle([x, y, x + 40, y + 18], fill='black')
        d.text((x + 4, y + 3), str(k), fill='white')
        lines.append(f'{k}\t{pid}')
    base = fn[:-5]
    sheet.save(os.path.join(out, base + '.jpg'), quality=80)
    open(os.path.join(out, base + '.txt'), 'w').write('\n'.join(lines))
    print(base, len(files))
