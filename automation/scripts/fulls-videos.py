#!/usr/bin/env python3
"""Fulls de fotogrames dels vídeos candidats (23.12.2026, petició d'en Rafael).

PER QUÈ EXISTEIX. La sessió editorial triava els vídeos relacionats pel títol i
el canal, sense veure'ls, i en sortien de molt pobres (el col·loqui per
videotrucada posat a «Què vol dir ser humans?», de Manel Sanromà). En Rafael vol
que, a més d'encaixar amb el tema, tinguin qualitat estètica o de realització.

La sessió no arriba a YouTube; GitHub Actions, sí. Aquest script (workflow
videos.yml) baixa la portada i els tres fotogrames que YouTube publica de cada
vídeo (cap al 25, el 50 i el 75 %) i en fa un full JPEG per objectiu, una fila
per vídeo. Els fulls es pugen a la branca `videos-fulls`, d'un sol commit, que se
sobreescriu: no fan créixer `main` ni surten al web.

  noticia__<slug>.jpg, tribuna__<id>.jpg…  candidats de les cerques recents
  lligats-peces-N.jpg                      vídeos que ja porten les peces

Mai no atura res: si un fotograma no es pot baixar, la casella queda en gris.
Ús: python3 automation/scripts/fulls-videos.py --sortida <dir> [--hores 30]
"""
import argparse, io, json, re, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H, PEU, FILES = 256, 144, 20, 9
ID_RE = re.compile(r'^[A-Za-z0-9_-]{11}$')
MARQUES = ('mqdefault', 'mq1', 'mq2', 'mq3')


def baixa(clau):
    vid, nom = clau
    try:
        r = urllib.request.Request(f'https://i.ytimg.com/vi/{vid}/{nom}.jpg', headers={'user-agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(r, timeout=15) as f:
            return clau, Image.open(io.BytesIO(f.read())).convert('RGB').resize((W, H))
    except Exception:
        return clau, None


def lletra():
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'):
        if Path(p).exists():
            return ImageFont.truetype(p, 13)
    return ImageFont.load_default()


def llegeix(ruta):
    try:
        return json.loads(Path(ruta).read_text('utf8'))
    except Exception:
        return {}


def main():
    a = argparse.ArgumentParser()
    a.add_argument('--sortida', required=True)
    a.add_argument('--hores', type=float, default=30)
    a.add_argument('--cerca', default='.content-state/videos-cerca.json')
    a.add_argument('--videos', default='public/data/videos.json')
    o = a.parse_args()
    out = Path(o.sortida)
    out.mkdir(parents=True, exist_ok=True)
    limit = datetime.now(timezone.utc) - timedelta(hours=o.hores)

    fulls = {}
    for c in llegeix(o.cerca).get('cerques', []):
        try:
            if datetime.fromisoformat(c['feta'].replace('Z', '+00:00')) < limit:
                continue
        except Exception:
            continue
        files = fulls.setdefault(c['objectiu'].replace(':', '__'), {})
        for r in c.get('resultats', []):
            if ID_RE.match(r.get('id', '')):
                files.setdefault(r['id'], f"{r['id']} · {r.get('canal', '')} · {r.get('durada', '')} · {r.get('titol', '')}")
    lligats = {v['id']: f"{v['id']} · {v.get('canal', '')} · {v['peca']}" for v in llegeix(o.videos).get('videos', [])
               if v.get('peca') and ID_RE.match(v.get('id', ''))}
    if lligats:
        fulls['lligats-peces'] = lligats

    claus = {(v, m) for f in fulls.values() for v in f for m in MARQUES}
    with ThreadPoolExecutor(16) as ex:
        imatges = dict(ex.map(baixa, claus))
    lt = lletra()
    n = 0
    for nom, files in fulls.items():
        llista = list(files.items())
        for k in range(0, len(llista), FILES):
            tros = llista[k:k + FILES]
            full = Image.new('RGB', (W * 4, (H + PEU) * len(tros)), 'white')
            d = ImageDraw.Draw(full)
            for i, (vid, peu) in enumerate(tros):
                y = i * (H + PEU)
                for j, m in enumerate(MARQUES):
                    full.paste(imatges.get((vid, m)) or Image.new('RGB', (W, H), '#bbb'), (j * W, y))
                d.text((4, y + H + 2), peu[:140], fill='black', font=lt)
            full.save(out / f'{nom[:150]}-{k // FILES + 1}.jpg', quality=78)
            n += 1
    bones = sum(1 for i in imatges.values() if i)
    print(f'Fulls: {n}. Fotogrames baixats: {bones}/{len(claus)}.')


if __name__ == '__main__':
    try:
        main()
    except Exception as e:  # mai no atura el workflow
        print(f'::warning::Fulls de fotogrames no fets: {e}')
        sys.exit(0)
