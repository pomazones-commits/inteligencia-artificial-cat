#!/usr/bin/env node
// Cerca de vídeos relacionats a YouTube (13.12.2026, petició d'en Rafael).
//
// PER QUÈ EXISTEIX. Fins ara els vídeos de les notícies només sortien de la
// llista tancada de canals oficials (recull-videos.mjs). En Rafael vol vídeos
// de relació estreta amb les notícies I amb les peces dels col·laboradors
// (tribuna, estudis, Veus d'empresa), de QUALSEVOL canal seriós i sense sostre.
// La sessió editorial no arriba a YouTube (ni la cerca web ni el sandbox), però
// GitHub Actions sí: per això la cerca va en dues passes.
//
//   1. La sessió editorial (Cowork) escriu incoming/videos-cerques.json amb les
//      consultes que vol fer per a cada notícia o peça:
//        [{ "objectiu": "noticia:<slug>" | "tribuna:<id>" | "estudis:<id>" | "empresa:<id>",
//           "consultes": ["neuralese IA", "IA idioma propio máquinas"] }]
//   2. El workflow videos.yml executa aquest script: fa les cerques (sense clau
//      d'API, llegint la pàgina de resultats de YouTube) i desa els candidats a
//      .content-state/videos-cerca.json (es conserven 10 dies).
//   3. A la passada següent, la sessió en tria un (o cap) per objectiu i el
//      lliga amb incoming/videos-assignats.json; recull-videos.mjs el comprova
//      amb l'oEmbed de YouTube i el desa a public/data/videos.json.
//
// Mai no atura res: si YouTube no respon, es conserva el que ja hi havia i
// acaba amb codi 0. Només reescriu el fitxer si canvia.
//
// Ús:
//   node automation/scripts/cerca-videos.mjs [--cerques incoming/videos-cerques.json]
//     [--sortida .content-state/videos-cerca.json] [--fixtures <dir>] [--dry-run]
//   node automation/scripts/cerca-videos.mjs --llista [--dies-noticies 3] [--dies-peces 10]
//     → per a la sessió editorial: notícies i peces recents sense vídeo, i els
//       candidats que ja s'han trobat per a cadascuna.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const OBJECTIU_RE = /^(noticia|tribuna|estudis|empresa):[a-z0-9][a-z0-9-]{0,200}$/;
const DIA = 86400000;
export const DIES_CONSERVA = 10;
export const MAX_CONSULTES_PASSADA = 40;
export const MAX_PER_CONSULTA = 8;
const DURADA_MIN = 60;          // segons: fora els Shorts i els talls
const DURADA_MAX = 3 * 3600;    // fora les retransmissions de jornades senceres

// --- Lectura de la pàgina de resultats ---------------------------------------

export function extreuInitialData(html) {
  const m = String(html).match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/)
    || String(html).match(/ytInitialData"\]\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}

function text(node) {
  if (!node) return '';
  if (typeof node.simpleText === 'string') return node.simpleText;
  if (Array.isArray(node.runs)) return node.runs.map(r => r.text || '').join('');
  return '';
}

export function segons(durada) {
  const parts = String(durada || '').trim().split(':').map(Number);
  if (!parts.length || parts.some(n => !Number.isFinite(n))) return 0;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

function* renderers(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 40) return;
  if (Array.isArray(node)) { for (const x of node) yield* renderers(x, depth + 1); return; }
  if (node.videoRenderer && typeof node.videoRenderer === 'object') { yield node.videoRenderer; return; }
  for (const k of Object.keys(node)) {
    // Les seccions de «Shorts» i de recomanacions no són resultats de la cerca.
    if (k === 'reelShelfRenderer' || k === 'shelfRenderer' || k === 'horizontalCardListRenderer') continue;
    yield* renderers(node[k], depth + 1);
  }
}

/** Resultats d'una pàgina de cerca → [{id, titol, canal, canalUrl, canalId, durada, publicat, vistes, descripcio, verificat}] */
export function parseResultats(html, { max = MAX_PER_CONSULTA } = {}) {
  const data = extreuInitialData(html);
  if (!data) return null;
  const out = [];
  const vistos = new Set();
  for (const r of renderers(data)) {
    const id = r.videoId;
    if (!ID_RE.test(id || '') || vistos.has(id)) continue;
    const durada = text(r.lengthText);
    const s = segons(durada);
    const directe = (r.badges || []).some(b => /LIVE/i.test(b?.metadataBadgeRenderer?.style || '')) || !durada;
    if (directe || s < DURADA_MIN || s > DURADA_MAX) continue;
    const owner = (r.ownerText?.runs || [])[0] || {};
    const browse = owner.navigationEndpoint?.browseEndpoint || {};
    const handle = browse.canonicalBaseUrl || '';
    const snippet = (r.detailedMetadataSnippets || [])[0]?.snippetText;
    vistos.add(id);
    out.push({
      id,
      titol: text(r.title).slice(0, 220),
      canal: String(owner.text || '').slice(0, 120),
      canalUrl: /^\/(@[\w.-]+|channel\/UC[\w-]{22}|c\/[\w.-]+|user\/[\w.-]+)$/.test(handle) ? `https://www.youtube.com${handle}` : '',
      canalId: /^UC[\w-]{22}$/.test(browse.browseId || '') ? browse.browseId : '',
      verificat: (r.ownerBadges || []).some(b => /VERIFIED/i.test(b?.metadataBadgeRenderer?.style || '')),
      durada,
      publicat: text(r.publishedTimeText),
      vistes: text(r.viewCountText),
      descripcio: text(snippet).replace(/\s+/g, ' ').trim().slice(0, 300)
    });
    if (out.length >= max) break;
  }
  return out;
}

async function cercaYoutube(consulta) {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(consulta)}&hl=es&gl=ES&sp=EgIQAQ%253D%253D`;
  const r = await fetch(url, {
    signal: AbortSignal.timeout(20000),
    headers: {
      'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      'accept-language': 'ca,es;q=0.9,en;q=0.8',
      // Sense aquesta galeta, des d'Europa YouTube torna la pàgina de consentiment.
      cookie: 'SOCS=CAI; CONSENT=YES+cb'
    }
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

// --- Fitxers -------------------------------------------------------------------

async function llegeixJson(ruta, perDefecte) {
  try { return JSON.parse(await readFile(ruta, 'utf8')); } catch { return perDefecte; }
}

export function normalitzaCerques(cerques) {
  const out = [];
  for (const c of Array.isArray(cerques) ? cerques : []) {
    const objectiu = String(c?.objectiu || '').trim();
    if (!OBJECTIU_RE.test(objectiu)) continue;
    const consultes = (Array.isArray(c.consultes) ? c.consultes : [c.consulta])
      .map(q => String(q || '').replace(/\s+/g, ' ').trim().slice(0, 120)).filter(Boolean).slice(0, 4);
    if (consultes.length) out.push({ objectiu, consultes });
  }
  return out;
}

function clau(objectiu, consulta) { return `${objectiu}|${consulta.toLowerCase()}`; }

export async function principal(argv = process.argv.slice(2), ara = new Date()) {
  const o = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    if (['dry-run', 'llista', 'auto-peces'].includes(k)) o[k] = true; else { o[k] = argv[i + 1]; i += 1; }
  }
  const arrel = process.cwd();
  const rutaSortida = resolve(arrel, o.sortida || '.content-state/videos-cerca.json');
  const anterior = await llegeixJson(rutaSortida, {});
  const limit = ara.getTime() - DIES_CONSERVA * DIA;
  const fetes = (Array.isArray(anterior?.cerques) ? anterior.cerques : [])
    .filter(c => c && OBJECTIU_RE.test(c.objectiu || '') && Date.parse(c.feta || '') >= limit);

  if (o.llista) return llista(arrel, fetes, o, ara);

  const demanades = normalitzaCerques(await llegeixJson(resolve(arrel, o.cerques || 'incoming/videos-cerques.json'), []));
  // 13.12.2026: les peces que publica publica-programades.yml surten després del
  // lot de les 06.05 i la sessió no les veu fins al lot següent. Amb --auto-peces,
  // les peces dels últims 2 dies sense vídeo ni cap cerca es cerquen soles (autor
  // + entitat, i el títol), perquè al lot següent ja hi hagi candidats per triar.
  if (o['auto-peces']) {
    const ambCerca = new Set([...fetes.map(c => c.objectiu), ...demanades.map(d => d.objectiu)]);
    for (const p of await pecesRecents(resolve(arrel, o['public-dir'] || 'public'), ara, 2)) {
      if (p.video || ambCerca.has(p.objectiu)) continue;
      const consultes = consultesAutomatiques(p);
      if (consultes.length) { demanades.push({ objectiu: p.objectiu, consultes }); console.log(`Cerca automàtica per a ${p.objectiu}: ${consultes.join(' | ')}`); }
    }
  }
  const jaFetes = new Set(fetes.map(c => clau(c.objectiu, c.consulta)));
  let fets = 0;
  let errors = 0;
  const noves = [];
  for (const { objectiu, consultes } of demanades) {
    for (const consulta of consultes) {
      if (jaFetes.has(clau(objectiu, consulta))) continue;
      if (fets >= MAX_CONSULTES_PASSADA) break;
      fets += 1;
      try {
        const html = o.fixtures
          ? await readFile(join(resolve(arrel, o.fixtures), `${encodeURIComponent(consulta)}.html`), 'utf8')
          : await cercaYoutube(consulta);
        const resultats = parseResultats(html);
        if (resultats === null) throw new Error('la pàgina no porta resultats llegibles (consentiment o canvi de format?)');
        noves.push({ objectiu, consulta, feta: ara.toISOString(), resultats });
        jaFetes.add(clau(objectiu, consulta));
        console.log(`${objectiu} · «${consulta}»: ${resultats.length} vídeos`);
      } catch (error) {
        errors += 1;
        console.warn(`::warning::Cerca «${consulta}» (${objectiu}) no feta: ${error.message}`);
      }
      if (!o.fixtures) await new Promise(r => setTimeout(r, 1500));
    }
  }
  const totes = [...noves, ...fetes];
  console.log(`Cerques noves: ${noves.length} (${errors} errors). Cerques guardades: ${totes.length}.`);
  if (JSON.stringify(totes) === JSON.stringify(Array.isArray(anterior?.cerques) ? anterior.cerques : [])) {
    console.log('Cap canvi: no es reescriu videos-cerca.json.');
    return 0;
  }
  if (o['dry-run']) return 0;
  await mkdir(dirname(rutaSortida), { recursive: true });
  await writeFile(rutaSortida, `${JSON.stringify({
    nota: 'GENERAT per automation/scripts/cerca-videos.mjs (workflow videos.yml). Candidats de les cerques que demana la sessió editorial a incoming/videos-cerques.json. No l\'editis a mà.',
    actualitzat: ara.toISOString(),
    cerques: totes
  }, null, 1)}\n`);
  console.log(`Desat ${rutaSortida}`);
  return 0;
}

// --- Llista per a la sessió editorial ------------------------------------------

function dataPeca(text) {
  const m = String(text || '').match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : NaN;
}

/** Totes les peces dels col·laboradors: Map "<tipus>:<id>" → { title, author, date, video }. */
export async function totesPeces(publicDir) {
  const llegeix = f => readFile(join(publicDir, f), 'utf8').catch(() => '');
  const w = {};
  vm.runInNewContext(await llegeix('peces.js'), { window: w, document: {} });
  const d = {};
  for (const f of ['tribuna.js', 'tribuna-arxiu.js', 'estudis.js', 'estudis-arxiu.js', 'empresa.js']) {
    const codi = await llegeix(f);
    if (codi) vm.runInNewContext(codi, { window: d });
  }
  const seccions = { tribuna: [d.IA_TRIBUNA || null].concat(d.IA_TRIBUNA_ARXIU || []), estudis: [d.IA_ESTUDI || null].concat(d.IA_ESTUDIS_ARXIU || []), empresa: [null].concat(d.IA_EMPRESA || []) };
  const out = new Map();
  for (const [tipus, llista] of Object.entries(seccions)) {
    const ids = w.IAPeces ? w.IAPeces.ids(tipus, llista) : [];
    llista.forEach((item, i) => {
      if (!item || !item.title || !ids[i] || out.has(`${tipus}:${ids[i]}`)) return;
      out.set(`${tipus}:${ids[i]}`, { title: item.title, author: item.author || '', org: item.org || '', date: item.date || '', video: item.video && ID_RE.test(item.video.id || '') ? item.video.id : '' });
    });
  }
  return out;
}

/** Consultes per defecte d'una peça: l'autor (amb l'entitat, si n'hi ha) i el títol escurçat. */
export function consultesAutomatiques(p) {
  const net = t => String(t || '').replace(/[«»"“”().:;!?¿¡]/g, ' ').replace(/\s+/g, ' ').trim();
  const autors = net(p.autor).split(/\s+(?:i|y|and)\s+|,/).map(a => a.trim()).filter(Boolean);
  const org = net(p.org);
  // «Nom (Entitat): «frase»» → només la frase.
  const cru = String(p.titol || '');
  const m = cru.match(/^[^:«]{3,90}:\s*(.+)$/);
  const titol = net(m && /«|^\s*\p{Lu}/u.test(m[1]) ? m[1] : cru).split(' ').slice(0, 9).join(' ');
  const out = [];
  if (autors[0]) out.push(org && !autors[0].includes(org) ? `${autors[0]} ${org}` : autors[0]);
  if (titol && titol.split(' ').length >= 3) out.push(titol);
  return out.slice(0, 3);
}

export async function pecesRecents(publicDir, ara, dies) {
  const videos = await llegeixJson(join(publicDir, 'data', 'videos.json'), {});
  const ambVideo = new Set((videos.videos || []).filter(v => v.peca).map(v => v.peca));
  const limit = ara.getTime() - dies * DIA;
  const out = [];
  for (const [objectiu, p] of await totesPeces(publicDir)) {
    const t = dataPeca(p.date);
    if (!(t >= limit) || t > ara.getTime() + DIA) continue;
    out.push({ objectiu, titol: p.title, autor: p.author, org: p.org, data: p.date, video: !!p.video || ambVideo.has(objectiu.replace(':', '/')) });
  }
  return out;
}

async function llista(arrel, fetes, o, ara) {
  const publicDir = resolve(arrel, o['public-dir'] || 'public');
  const diesN = Number(o['dies-noticies']) > 0 ? Number(o['dies-noticies']) : 3;
  const diesP = Number(o['dies-peces']) > 0 ? Number(o['dies-peces']) : 10;
  const perObjectiu = new Map();
  for (const c of fetes) {
    const l = perObjectiu.get(c.objectiu) || [];
    for (const r of c.resultats || []) if (!l.some(x => x.id === r.id)) l.push({ ...r, consulta: c.consulta });
    perObjectiu.set(c.objectiu, l);
  }
  const mostra = (objectiu, capcalera) => {
    console.log(capcalera);
    for (const r of perObjectiu.get(objectiu) || []) {
      console.log(`    · ${r.id} | ${r.canal}${r.verificat ? ' ✔' : ''} | ${r.durada} | ${r.publicat || '?'} | ${r.vistes || '?'} | ${r.titol}`);
      if (r.descripcio) console.log(`      ${r.descripcio}`);
    }
    if (!perObjectiu.has(objectiu)) console.log('    (encara cap cerca)');
  };

  const arxiu = await llegeixJson(join(publicDir, 'data', 'archive.json'), []);
  const videos = await llegeixJson(join(publicDir, 'data', 'videos.json'), {});
  const lligades = new Set((videos.videos || []).filter(v => v.noticia).map(v => v.noticia));
  const limitN = ara.getTime() - diesN * DIA;
  const avui = await llegeixJson(join(publicDir, 'data', 'articles.json'), {});
  // 13.12.2026: també les notícies només del radar català (data/radar-arxiu.json),
  // que no són a l'hemeroteca i fins ara no sortien a la llista.
  const radarArxiu = await llegeixJson(join(publicDir, 'data', 'radar-arxiu.json'), []);
  const vistes = new Set();
  const noticies = [...(Array.isArray(avui?.items) ? avui.items.map(n => ({ ...n, editionDate: n.editionDate || ara.toISOString() })) : []), ...(Array.isArray(arxiu) ? arxiu : []), ...(Array.isArray(radarArxiu) ? radarArxiu : [])]
    .filter(n => n?.slug && !vistes.has(n.slug) && vistes.add(n.slug) && Date.parse(n.editionDate || n.date || '') >= limitN);
  console.log(`== Notícies dels últims ${diesN} dies sense vídeo ==`);
  for (const n of noticies) {
    if ((n.video && n.video.id) || lligades.has(n.slug)) continue;
    mostra(`noticia:${n.slug}`, `noticia:${n.slug} — ${n.title}`);
  }
  console.log(`\n== Peces dels col·laboradors dels últims ${diesP} dies sense vídeo ==`);
  for (const p of await pecesRecents(publicDir, ara, diesP)) {
    if (p.video) continue;
    mostra(p.objectiu, `${p.objectiu} — ${p.titol} (${p.autor}, ${p.data})`);
  }
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  principal().then(code => process.exit(code)).catch(error => {
    console.warn(`::warning::Cerca de vídeos interrompuda: ${error?.stack || error}`);
    process.exit(0);
  });
}
