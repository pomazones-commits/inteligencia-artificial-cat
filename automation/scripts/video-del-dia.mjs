// Vídeo del dia a la capçalera de la portada (23.12.2026, encàrrec d'en Rafael).
//
//   node automation/scripts/video-del-dia.mjs --video <id o enllaç de YouTube> --titol "…" [--data AAAA-MM-DD]
//
// Escriu public/data/video-del-dia.json. app.js el mostra en lloc de la imatge del
// dia des que es desplega fins que surt l'edició de l'endemà (la de les 06.05). No cal
// treure'l mai a mà: caduca sol. El fa servir la tasca del vídeo diari, just després
// de publicar a YouTube, i només amb un vídeo públic.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function preparaVideo({ video, titol, data }) {
  const text = String(video || '').trim();
  const id = /^[A-Za-z0-9_-]{11}$/.test(text)
    ? text
    : (text.match(/^https:\/\/(?:youtu\.be\/|(?:www\.)?youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([A-Za-z0-9_-]{11})(?:[?&#].*)?$/) || [])[1];
  if (!id) throw new Error('Cal un identificador o un enllaç de YouTube vàlid (--video).');
  const net = String(titol || '').trim();
  if (!net || net.length > 100) throw new Error('Cal un títol d\'entre 1 i 100 caràcters (--titol).');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '') || Number.isNaN(Date.parse(data))) throw new Error('La data ha de ser AAAA-MM-DD (--data).');
  return { date: data, id, titol: net };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = nom => { const i = process.argv.indexOf(`--${nom}`); return i > 0 ? process.argv[i + 1] : undefined; };
  const avui = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
  try {
    const fitxa = preparaVideo({ video: arg('video'), titol: arg('titol'), data: arg('data') || avui });
    writeFileSync(new URL('../../public/data/video-del-dia.json', import.meta.url), JSON.stringify(fitxa, null, 2) + '\n');
    console.log(`Vídeo del dia ${fitxa.date}: ${fitxa.id} · ${fitxa.titol}`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
