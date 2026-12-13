// Prova d'un sol ús (13.12.2026): des de GitHub Actions, es pot obtenir la
// transcripció d'un vídeo de YouTube? Si sí, es podrien fer subtítols en català
// propis per als vídeos lligats. Escriu el resultat a .content-state/prova-transcripcio.json.
import { writeFile } from 'node:fs/promises';
const IDS = (process.argv[2] || 'zqzk43bSdDI,kruJbaZHmKA,4Gh1qXAp6jI').split(',');
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const H = { 'user-agent': UA, 'accept-language': 'en,ca;q=0.8', cookie: 'SOCS=CAI; CONSENT=YES+cb' };
const res = [];
for (const id of IDS) {
  const r = { id };
  try {
    const html = await (await fetch(`https://www.youtube.com/watch?v=${id}&hl=en`, { headers: H, signal: AbortSignal.timeout(20000) })).text();
    r.htmlBytes = html.length;
    r.botWall = /confirm you.re not a bot|Sign in to confirm/i.test(html);
    const m = html.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\});(?:var|<\/script>)/s);
    const pr = m ? JSON.parse(m[1]) : null;
    r.playability = pr?.playabilityStatus?.status;
    const tracks = pr?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
    r.tracks = tracks.map(t => `${t.languageCode}${t.kind === 'asr' ? '(asr)' : ''}`);
    const t = tracks.find(x => x.kind !== 'asr') || tracks[0];
    if (t) {
      const url = t.baseUrl + '&fmt=json3';
      r.potRequired = /exp=xpe/.test(t.baseUrl);
      const tr = await fetch(url, { headers: H, signal: AbortSignal.timeout(20000) });
      const body = await tr.text();
      r.timedtextStatus = tr.status; r.timedtextBytes = body.length;
      try { const j = JSON.parse(body); r.events = (j.events || []).filter(e => e.segs).length; r.mostra = (j.events || []).filter(e => e.segs).slice(5, 8).map(e => e.segs.map(s => s.utf8).join('')); } catch { r.json = false; }
    }
  } catch (e) { r.error = String(e.message || e); }
  res.push(r);
}
console.log(JSON.stringify(res, null, 2));
await writeFile('.content-state/prova-transcripcio.json', JSON.stringify({ quan: new Date().toISOString(), res }, null, 2) + '\n');
