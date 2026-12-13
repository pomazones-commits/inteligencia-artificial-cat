#!/usr/bin/env node
// Recollida de vídeos dels canals oficials (09.10.2026).
//
// PER QUÈ EXISTEIX. Durant la primera setmana de la prova pilot de vídeos
// (06-09.10.2026) no en va sortir CAP: de 60 notícies, zero vídeos. La causa no
// era el criteri sinó el mètode de cerca: la sessió editorial havia de trobar
// els vídeos amb «site:youtube.com» a l'eina de cerca web, i aquesta eina
// ignora el filtre i no torna cap enllaç de YouTube. El sandbox de la sessió
// tampoc no arriba a youtube.com (403 del proxy), ni als RSS dels canals.
//
// QUÈ FA. Aquest script corre a GitHub Actions (videos.yml), que sí que hi
// arriba, i llegeix el RSS PÚBLIC de cada canal de la llista tancada
// automation/video-channels.json (no cal cap clau d'API):
//
//   1. Agafa els vídeos dels últims 21 dies (sense Shorts). Als canals amb
//      "filtre": true només els que parlen d'IA (títol o inici de la descripció).
//   2. Els fusiona amb public/data/videos.json, que és el que llegeixen la
//      secció /videos i la sessió editorial quan tria vídeos per a les notícies.
//   3. Aplica incoming/videos-assignats.json: la sessió editorial hi pot lligar
//      un vídeo que ha arribat TARD a una notícia que ja es va publicar (les
//      peces de 3Cat, les gravacions de congressos i els vídeos explicatius
//      solen arribar hores o dies després de la notícia escrita).
//   4. Lliga també els vídeos que ja porta una notícia publicada (camp `video`
//      del lot), perquè la secció hi posi l'enllaç a la notícia.
//   5. Baixa la miniatura de cada vídeo a public/assets/videos/<id>.jpg, perquè
//      la secció no demani res a servidors de Google abans que el lector faci
//      clic (avís legal: el web no envia l'adreça IP dels lectors a tercers).
//
//   6. (13.12.2026) Accepta també vídeos de FORA de la llista tancada que la
//      sessió editorial hagi triat entre els candidats de cerca-videos.mjs (o
//      que en Rafael hagi demanat): es comproven amb l'oEmbed de YouTube (títol
//      i canal reals) i s'hi afegeixen amb "grup": "relacionat". I es poden
//      lligar a peces dels col·laboradors amb "objectiu": "tribuna:<id>",
//      "estudis:<id>" o "empresa:<id>" (camp "peca" = "<tipus>/<id>"; peca.php
//      el mostra sota el text). Sense sostre: un vídeo per notícia o peça.
//
// Només reescriu videos.json si la llista ha canviat (no hi ha commits buits).
// MAI no atura res: si un canal no respon, se'n conserven els vídeos que ja hi
// havia i acaba amb codi 0.
//
// Ús:
//   node automation/scripts/recull-videos.mjs [--canals automation/video-channels.json]
//     [--sortida public/data/videos.json] [--miniatures public/assets/videos]
//     [--assignacions incoming/videos-assignats.json] [--public-dir public]
//     [--fixtures <dir amb <channelId>.xml>] [--sense-miniatures] [--dry-run]
//   node automation/scripts/recull-videos.mjs --candidats [--dies 4]
//     → llista per a la sessió editorial (no baixa res; llegeix videos.json).

import { readFile, writeFile, mkdir, readdir, unlink, access } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const DIES_FINESTRA = 21;
export const DIES_ENLLACATS = 365;
export const MAX_SOLTS = 200;
export const MAX_ENLLACATS = 400;
const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const CANAL_RE = /^UC[A-Za-z0-9_-]{22}$/;
const GRUPS = new Set(['catala', 'empreses', 'ciencia']);
const DIA = 86400000;

// --- Detecció de vídeos sobre IA ------------------------------------------

// Sigles: amb majúscules exactes, perquè «ai» o «ia» dins d'una paraula no comptin.
const IA_SIGLES = /(^|[^\p{L}\p{N}])(IA|AI|IAG|LLMs?|GPT(-\d+(\.\d+)?)?|AGI)(?=$|[^\p{L}\p{N}])/u;
const IA_TERMES = new RegExp([
  'intel[·.\\-‧•]?lig[eè]ncia artificial', 'inteligencia artificial', 'intelligence artificielle',
  'artificial intelligence', 'machine learning', 'aprenentatge autom[àa]tic', 'aprendizaje autom[áa]tico',
  'deep learning', 'xarxes? neuronals?', 'redes? neuronales?', 'neural networks?',
  'models? de llenguatge', 'modelos? de lenguaje', 'language models?',
  'chatgpt', 'openai', 'gemini', 'copilot', 'claude', 'anthropic', 'deepmind', 'llama',
  'chatbots?', 'xatbots?', 'ia generativa', 'generative ai', 'agents? d\'ia', 'ai agents?'
].join('|'), 'iu');

export function parlaDIA(text) {
  const t = String(text || '');
  return IA_SIGLES.test(t) || IA_TERMES.test(t);
}

// --- Categoria temàtica (secció /videos) ------------------------------------
//
// Una sola categoria per vídeo, la primera regla que encaixa en aquest ordre (les
// més concretes primer). Es calcula de nou a cada passada a partir del títol i de
// l'inici de la descripció, de manera que canviar una regla reclassifica tota la
// llista sense tocar res a mà.
export const CATEGORIES = [
  ['robotica', /\brobots?\b|rob[òo]tic|robotics|humanoid/i],
  ['salut', /\bhealth|m[eèé]dic|\bsalut\b|\bsalud\b|hospital|c[àaá]ncer|diagnos|diagnòs|patients?\b|pacients?|cl[ií]nic|drug discovery|f[àa]rmac/i],
  ['maquinari', /\bchips?\b|\bgpus?\b|data ?cent(er|re)s?|centres? de dades|centros? de datos|supercomput|\bdgx\b|\brtx\b|blackwell|bluefield|hardware|maquinari|semiconduct|ai factor|in space|\bsatel|sat[èe]l·?lit|\blasers?\b/i],
  // «How Oracle uses…», «How Sophos cuts…»: el nom propi amb majúscula, el verb tant se val.
  ['empreses', /\bHow [A-Z][\w&.'-]*(?: [A-Z][\w&.'-]*)? (?:[Uu]ses|[Cc]uts|[Bb]uilt|[Bb]uilds|[Tt]ransforms|[Ss]cales|[Hh]elps|is using)\b/],
  ['empreses', /customer stor|\bstartups?\b|inception|enterprise|empreses?\b|empresas?\b|business|negoci|employees|treballadors|case stud|cas d'[úu]s/i],
  ['programacio', /\bcodex\b|\bcode\b|coding|\bcodi\b|programaci|developers?|desenvolupador|\bsdk\b|devday/i],
  ['societat', /safety|security|seguretat|seguridad|cyber|ciber|threat|regulat|regulaci|ai act|\blleis?\b|\blaws?\b|policy|pol[ií]tica|deepfake|watermark|marca d'aigua|ethic|[èe]tic|responsible|responsable|privacy|privacitat|educa|school|escola|\bjobs\b|\btreball\b|empleo|democr|election|elecci|women|\bdones\b|infants|children/i],
  ['ciencia', /research|recerca|investigaci|science|scientific|ci[èe]ncia|cient[ií]fic|biolog|molecul|\bdna\b|\badn\b|protein|prote[iï]n|\bmath|matem[àa]t|erd[őo]s|physics|f[íi]sica|climate|\bclima\b|weather|alphafold|\blab\b|laborator/i],
  ['programacio', /\bcodex\b|\bcode\b|coding|\bcodi\b|programaci|developers?|desenvolupador|\bapis?\b|\bsdk\b|plugins?|\bagents?\b|agentic|build(?:ing)? with|devday|embedding|fine-tun|\bprompts?\b|no-code/i],
  ['models', /introducing|presentem|presenta|launch|llan[çc]a|\bmodels?\b|modelo|\bgpt|gemini|claude|llama|gemma|chatgpt|copilot|text-to-speech|\bvoices?\b|\bveu\b|\bsora\b|\bveo\b|\bapp\b|aplicaci/i]
];

export function categoritza(titol, descripcio = '') {
  const text = `${titol || ''}\n${String(descripcio || '').slice(0, 300)}`;
  // El títol mana: si ja encaixa en una categoria, la descripció no la canvia.
  for (const font of [String(titol || ''), text]) {
    for (const [id, re] of CATEGORIES) if (re.test(font)) return id;
  }
  return 'altres';
}

// --- Llengua del vídeo (per als subtítols) ---------------------------------

const MARQUES = {
  ca: new Set(['amb', 'dels', 'als', 'aquest', 'aquesta', 'aquests', 'perquè', 'també', 'però', 'són', 'és', 'els', 'què', 'més', 'nou', 'nova', 'com', 'per', 'i', 'cap', 'fins', 'ara', 'avui']),
  es: new Set(['con', 'del', 'los', 'las', 'el', 'y', 'por', 'qué', 'más', 'nuevo', 'nueva', 'también', 'pero', 'son', 'es', 'para', 'cómo', 'hoy', 'ahora', 'hasta']),
  en: new Set(['the', 'and', 'with', 'of', 'for', 'how', 'what', 'new', 'is', 'are', 'to', 'your', 'our', 'we', 'in', 'on', 'from', 'this', 'meet', 'introducing'])
};

export function detectaIdioma(text, perDefecte = 'en') {
  const t = String(text || '').toLowerCase();
  const paraules = t.match(/[\p{L}·']+/gu) || [];
  const punts = { ca: 0, es: 0, en: 0 };
  for (const p of paraules) {
    for (const llengua of Object.keys(MARQUES)) if (MARQUES[llengua].has(p)) punts[llengua] += 1;
    if (/^[ld]'/.test(p) || p.includes('l·l')) punts.ca += 1;
  }
  if (/[ñ¿¡]/.test(t)) punts.es += 2;
  const ordre = Object.entries(punts).sort((a, b) => b[1] - a[1]);
  if (ordre[0][1] >= 2 && ordre[0][1] > ordre[1][1]) return ordre[0][0];
  return /^[a-z]{2}$/.test(perDefecte) ? perDefecte : 'en';
}

// --- RSS de YouTube ----------------------------------------------------------

function decodeXml(value) {
  return String(value || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (match, ent) => {
      const e = ent.toLowerCase();
      if (e === 'amp') return '&';
      if (e === 'lt') return '<';
      if (e === 'gt') return '>';
      if (e === 'quot') return '"';
      if (e === 'apos') return "'";
      const code = e.startsWith('#x') ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : match;
    });
}

function etiqueta(bloc, nom) {
  const re = new RegExp(`<${nom}(?:\\s[^>]*)?>([\\s\\S]*?)</${nom}>`);
  const m = String(bloc || '').match(re);
  return m ? decodeXml(m[1]).replace(/\s+/g, ' ').trim() : '';
}

export function parseFeed(xml) {
  const text = String(xml || '');
  const capcalera = text.split(/<entry[\s>]/)[0];
  const feed = { canal: etiqueta(capcalera, 'title'), canalId: etiqueta(capcalera, 'yt:channelId'), entrades: [] };
  for (const m of text.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/g)) {
    const bloc = m[1];
    const id = etiqueta(bloc, 'yt:videoId');
    if (!ID_RE.test(id)) continue;
    const enllac = (bloc.match(/<link[^>]*href="([^"]+)"/) || [])[1] || '';
    feed.entrades.push({
      id,
      titol: etiqueta(bloc, 'title'),
      publicat: etiqueta(bloc, 'published'),
      descripcio: etiqueta(bloc, 'media:description'),
      shorts: /\/shorts\//.test(enllac)
    });
  }
  return feed;
}

export function seleccionaEntrades(feed, canal, { ara = new Date(), dies = DIES_FINESTRA, exclou = new Set() } = {}) {
  const limit = ara.getTime() - dies * DIA;
  const sostre = ara.getTime() + 3600000;
  const triats = [];
  for (const e of feed?.entrades || []) {
    if (e.shorts || exclou.has(e.id)) continue;
    const t = Date.parse(e.publicat);
    if (!Number.isFinite(t) || t < limit || t > sostre) continue;
    const inici = (e.descripcio || '').slice(0, 400);
    if (canal.filtre && !parlaDIA(`${e.titol}\n${inici}`)) continue;
    triats.push({
      id: e.id,
      titol: e.titol.slice(0, 200),
      canal: canal.nom,
      canalId: canal.id,
      grup: canal.grup,
      categoria: categoritza(e.titol, inici),
      idioma: detectaIdioma(`${e.titol} ${inici.slice(0, 200)}`, canal.idioma),
      publicat: new Date(t).toISOString(),
      // Només per a la sessió editorial (per triar i resumir): la secció no la mostra.
      ...(inici ? { descripcio: inici.slice(0, 300) } : {})
    });
  }
  return triats;
}

// --- Fusió amb el que ja hi havia -------------------------------------------

function videoValid(v) {
  return v && typeof v === 'object' && ID_RE.test(v.id || '') && Number.isFinite(Date.parse(v.publicat || ''));
}

export function fusiona(existents, nous, { ara = new Date(), dies = DIES_FINESTRA, exclou = new Set() } = {}) {
  const limitSolts = ara.getTime() - dies * DIA;
  const limitEnllacats = ara.getTime() - DIES_ENLLACATS * DIA;
  const perId = new Map();
  for (const v of Array.isArray(existents) ? existents : []) {
    if (!videoValid(v) || exclou.has(v.id)) continue;
    const t = Date.parse(v.publicat);
    // Els vídeos relacionats (de qualsevol canal) només hi són perquè estan lligats: no caduquen per data.
    if (v.grup !== 'relacionat' && t < ((v.noticia || v.peca) ? limitEnllacats : limitSolts)) continue;
    perId.set(v.id, { ...v });
  }
  for (const v of nous) {
    if (!videoValid(v) || exclou.has(v.id)) continue;
    const anterior = perId.get(v.id);
    if (!anterior) { perId.set(v.id, { ...v }); continue; }
    // El RSS mana sobre el títol (el canal el pot haver retocat); el que ha
    // decidit la sessió editorial (notícia, resum, llengua) es conserva.
    perId.set(v.id, {
      ...v,
      ...(anterior.noticia ? { idioma: anterior.idioma } : {}),
      ...pick(anterior, ['noticia', 'noticiaTitol', 'peca', 'pecaTitol', 'resum', 'miniatura'])
    });
  }
  const tots = [...perId.values()].sort(ordre);
  const solts = tots.filter(v => !v.noticia && !v.peca).slice(0, MAX_SOLTS);
  const enllacats = tots.filter(v => v.noticia || v.peca).slice(0, MAX_ENLLACATS);
  return [...solts, ...enllacats].sort(ordre);
}

// Més nou primer; a igual data, per identificador (un ordre estable evita
// reescriure videos.json —i fer un commit— sense cap canvi real).
function ordre(a, b) {
  return (Date.parse(b.publicat) - Date.parse(a.publicat)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function pick(obj, claus) {
  const out = {};
  for (const k of claus) if (obj[k] !== undefined && obj[k] !== '') out[k] = obj[k];
  return out;
}

// --- Lligams vídeo ↔ notícia ------------------------------------------------

export function youtubeId(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return '';
  if (ID_RE.test(text)) return text;
  let url;
  try { url = new URL(text); } catch { return ''; }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  let id = '';
  if (host === 'youtu.be') id = url.pathname.split('/')[1] || '';
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = url.searchParams.get('v') || '';
    const m = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
    if (!id && m) id = m[1];
  }
  return ID_RE.test(id) ? id : '';
}

function lliga(video, slug, titol, resum, idioma) {
  video.noticia = slug;
  if (titol) video.noticiaTitol = String(titol).slice(0, 220);
  if (resum) video.resum = String(resum).replace(/\s+/g, ' ').trim().slice(0, 600);
  if (/^[a-z]{2}$/.test(idioma || '')) video.idioma = idioma;
}

// Una notícia té com a molt un vídeo: si un altre ja la tenia, se li treu.
function deslligaAltres(videos, slug, idQueEsQueda) {
  for (const v of videos) {
    if (v.noticia === slug && v.id !== idQueEsQueda) { delete v.noticia; delete v.noticiaTitol; delete v.resum; }
  }
}

/**
 * noticies: Map slug → { title, video? } (les notícies publicades).
 * Retorna { aplicades, rebutjades } i modifica `videos` al seu lloc.
 */
export function aplicaAssignacions(videos, assignacions, noticies, peces = new Map()) {
  const perId = new Map(videos.map(v => [v.id, v]));
  const aplicades = [];
  const rebutjades = [];
  for (const a of Array.isArray(assignacions) ? assignacions : []) {
    if (!a || typeof a !== 'object') continue;
    const id = youtubeId(String(a.video ?? a.id ?? a.url ?? ''));
    const objectiu = objectiuDe(a);
    if (objectiu && !objectiu.startsWith('noticia:')) {
      // Peça d'un col·laborador (13.12.2026).
      const clau = objectiu.replace(':', '/');
      if (!id || !perId.has(id)) { rebutjades.push(`${id || a.video || '?'} → no s'ha pogut comprovar a YouTube`); continue; }
      if (!peces.has(objectiu)) { rebutjades.push(`${id} → «${objectiu}» no és cap peça publicada`); continue; }
      const v = perId.get(id);
      if ((v.noticia) || (v.peca && v.peca !== clau)) { rebutjades.push(`${id} → ja està lligat a «${v.noticia || v.peca}»`); continue; }
      if (peces.get(objectiu).video && peces.get(objectiu).video !== id) { rebutjades.push(`${id} → «${objectiu}» ja porta un altre vídeo`); continue; }
      for (const altre of videos) if (altre.peca === clau && altre.id !== id) { delete altre.peca; delete altre.pecaTitol; delete altre.resum; }
      v.peca = clau;
      v.pecaTitol = String(peces.get(objectiu).title || '').slice(0, 220);
      if (a.resum) v.resum = String(a.resum).replace(/\s+/g, ' ').trim().slice(0, 600);
      const idioma = String(a.idioma || '').toLowerCase();
      if (/^[a-z]{2}$/.test(idioma)) v.idioma = idioma;
      aplicades.push(`${id} → ${clau}`);
      continue;
    }
    const slug = objectiu ? objectiu.slice('noticia:'.length) : String(a.slug || '').trim();
    if (!id || !perId.has(id)) { rebutjades.push(`${id || a.video || '?'} → no és a la llista ni s'ha pogut comprovar a YouTube`); continue; }
    if (!noticies.has(slug)) { rebutjades.push(`${id} → «${slug}» no és cap notícia publicada`); continue; }
    const v = perId.get(id);
    if ((v.noticia && v.noticia !== slug) || v.peca) { rebutjades.push(`${id} → ja està lligat a «${v.noticia || v.peca}»`); continue; }
    if (noticies.get(slug).video && noticies.get(slug).video !== id) { rebutjades.push(`${id} → «${slug}» ja porta un altre vídeo`); continue; }
    deslligaAltres(videos, slug, id);
    lliga(v, slug, noticies.get(slug).title, a.resum, String(a.idioma || '').toLowerCase());
    aplicades.push(`${id} → ${slug}`);
  }
  return { aplicades, rebutjades };
}

const OBJECTIU_RE = /^(noticia|tribuna|estudis|empresa):[a-z0-9][a-z0-9-]{0,200}$/;
export function objectiuDe(a) {
  const o = String(a?.objectiu || '').trim();
  return OBJECTIU_RE.test(o) ? o : '';
}

/** «hace 3 días», «3 days ago», «fa 2 setmanes» → data aproximada (ISO); si no s'entén, ara. */
export function dataAproximada(text, ara = new Date()) {
  const t = String(text || '').toLowerCase();
  const m = t.match(/(\d+)\s*(segon|second|segundo|minut|minuto|hora|hour|dia|día|day|setman|semana|week|mes|month|any|año|year)/);
  if (!m) return ara.toISOString();
  const n = Number(m[1]);
  const u = m[2];
  const dies = /segon|second|segundo|minut|minuto|hora|hour/.test(u) ? 0
    : /dia|día|day/.test(u) ? n : /setman|semana|week/.test(u) ? 7 * n
    : /mes|month/.test(u) ? 30 * n : 365 * n;
  return new Date(ara.getTime() - dies * DIA).toISOString();
}

/**
 * Vídeos assignats que no són a la llista tancada (13.12.2026): es comproven
 * amb l'oEmbed de YouTube (si no hi és o no deixa incrustar-lo, no entra) i
 * s'afegeixen a `videos` amb "grup": "relacionat". `candidats`: Map id → dades
 * de la cerca (canal, canalUrl, canalId, publicat, descripcio), si n'hi ha.
 */
export async function incorporaRelacionats(videos, assignacions, { candidats = new Map(), exclou = new Set(), oembed = oembedYoutube, ara = new Date() } = {}) {
  const perId = new Map(videos.map(v => [v.id, v]));
  const afegits = [];
  for (const a of Array.isArray(assignacions) ? assignacions : []) {
    const id = youtubeId(String(a?.video ?? a?.id ?? a?.url ?? ''));
    if (!id || perId.has(id) || exclou.has(id)) continue;
    let dades;
    try { dades = await oembed(id); } catch (error) {
      console.warn(`::warning::Vídeo ${id}: l'oEmbed de YouTube no respon o no deixa incrustar-lo (${error.message}).`);
      continue;
    }
    if (!dades || !dades.title) continue;
    const c = candidats.get(id) || {};
    const canalUrl = /^https:\/\/(www\.)?youtube\.com\//.test(String(dades.author_url || '')) ? dades.author_url : (c.canalUrl || '');
    const idioma = String(a.idioma || '').toLowerCase();
    const v = {
      id,
      titol: String(dades.title).slice(0, 220),
      canal: String(dades.author_name || c.canal || '').slice(0, 120),
      ...(/^UC[\w-]{22}$/.test(c.canalId || '') ? { canalId: c.canalId } : {}),
      ...(canalUrl ? { canalUrl } : {}),
      grup: 'relacionat',
      idioma: /^[a-z]{2}$/.test(idioma) ? idioma : detectaIdioma(dades.title),
      publicat: dataAproximada(c.publicat, ara),
      ...(c.descripcio ? { descripcio: String(c.descripcio).slice(0, 300) } : {})
    };
    v.categoria = categoritza(v.titol, v.descripcio);
    videos.push(v);
    perId.set(id, v);
    afegits.push(`${id} (${v.canal}: ${v.titol})`);
  }
  return afegits;
}

async function oembedYoutube(id) {
  const text = await baixa(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`, { timeout: 10000 });
  return JSON.parse(text);
}

/** Candidats de la cerca (.content-state/videos-cerca.json) → Map id → dades. */
export function candidatsDeCerca(cerca) {
  const out = new Map();
  for (const c of Array.isArray(cerca?.cerques) ? cerca.cerques : []) {
    for (const r of Array.isArray(c?.resultats) ? c.resultats : []) if (ID_RE.test(r?.id || '') && !out.has(r.id)) out.set(r.id, r);
  }
  return out;
}

/** Les notícies que ja porten `video` (camí del lot) queden lligades a la secció. */
export function lligaVideosDeNoticies(videos, noticies) {
  const perId = new Map(videos.map(v => [v.id, v]));
  let lligats = 0;
  for (const [slug, n] of noticies) {
    const v = n.video ? perId.get(n.video) : null;
    if (!v || v.noticia) continue;
    deslligaAltres(videos, slug, v.id);
    lliga(v, slug, n.title, n.resum, n.idioma);
    lligats += 1;
  }
  return lligats;
}

async function llegeixJson(ruta, perDefecte) {
  try { return JSON.parse(await readFile(ruta, 'utf8')); } catch { return perDefecte; }
}

export async function carregaNoticies(publicDir) {
  const noticies = new Map();
  const afegeix = item => {
    if (!item || typeof item !== 'object' || !item.slug) return;
    const anterior = noticies.get(item.slug) || {};
    const v = item.video && typeof item.video === 'object' ? item.video : null;
    noticies.set(item.slug, {
      title: item.title || anterior.title || '',
      video: (v && ID_RE.test(v.id || '') && v.verificat) ? v.id : anterior.video,
      resum: v?.resum || anterior.resum,
      idioma: v?.idioma || anterior.idioma
    });
  };
  const arxiu = await llegeixJson(join(publicDir, 'data', 'archive.json'), []);
  if (Array.isArray(arxiu)) arxiu.forEach(afegeix);
  const edicions = await llegeixJson(join(publicDir, 'data', 'arxiu.json'), {});
  for (const ed of Array.isArray(edicions?.editions) ? edicions.editions.slice(0, 30) : []) {
    (ed.items || []).forEach(afegeix);
  }
  const avui = await llegeixJson(join(publicDir, 'data', 'articles.json'), {});
  (Array.isArray(avui?.items) ? avui.items : []).forEach(afegeix);
  return noticies;
}

// --- Xarxa -------------------------------------------------------------------

async function baixa(url, { timeout = 15000, binari = false } = {}) {
  let darrer = '';
  for (let intent = 0; intent < 2; intent += 1) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { 'user-agent': 'inteligencia-artificial.cat (recollida de vídeos)' } });
      if (r.ok) return binari ? Buffer.from(await r.arrayBuffer()) : await r.text();
      darrer = `HTTP ${r.status}`;
      if (r.status === 404) break;
    } catch (error) {
      darrer = error?.name === 'TimeoutError' ? 'temps esgotat' : String(error?.message || error);
    }
  }
  throw new Error(darrer || 'error desconegut');
}

async function existeix(ruta) {
  try { await access(ruta); return true; } catch { return false; }
}

async function miniatures(videos, dir, { limit = 60 } = {}) {
  await mkdir(dir, { recursive: true });
  let baixades = 0;
  for (const v of videos) {
    const fitxer = join(dir, `${v.id}.jpg`);
    if (await existeix(fitxer)) { v.miniatura = `/assets/videos/${v.id}.jpg`; continue; }
    delete v.miniatura;
    if (baixades >= limit) continue;
    try {
      const bytes = await baixa(`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, { timeout: 10000, binari: true });
      if (bytes.length < 500 || bytes.length > 300000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('no és un JPEG');
      await writeFile(fitxer, bytes);
      v.miniatura = `/assets/videos/${v.id}.jpg`;
      baixades += 1;
    } catch (error) {
      console.warn(`::warning::Miniatura de ${v.id} no baixada (${error.message}); la secció hi posarà un fons llis.`);
    }
  }
  // Fora les miniatures de vídeos que ja no hi són (només fitxers amb nom d'identificador).
  const vius = new Set(videos.map(v => `${v.id}.jpg`));
  for (const nom of await readdir(dir).catch(() => [])) {
    if (/^[A-Za-z0-9_-]{11}\.jpg$/.test(nom) && !vius.has(nom)) await unlink(join(dir, nom)).catch(() => {});
  }
  return baixades;
}

// --- Configuració ------------------------------------------------------------

export function validaCanals(config) {
  const canals = [];
  const errors = [];
  for (const c of Array.isArray(config?.canals) ? config.canals : []) {
    if (!c || !CANAL_RE.test(c.id || '') || !c.nom || !GRUPS.has(c.grup)) { errors.push(`canal invàlid: ${JSON.stringify(c)}`); continue; }
    canals.push({ nom: String(c.nom), id: c.id, grup: c.grup, idioma: /^[a-z]{2}$/.test(c.idioma || '') ? c.idioma : 'en', filtre: c.filtre !== false });
  }
  const exclou = new Set((Array.isArray(config?.exclou) ? config.exclou : []).filter(id => ID_RE.test(id)));
  return { canals, exclou, errors };
}

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const clau = a.slice(2);
    if (['dry-run', 'sense-miniatures', 'candidats'].includes(clau)) out[clau] = true;
    else { out[clau] = argv[i + 1]; i += 1; }
  }
  return out;
}

const CAMPS = ['id', 'titol', 'canal', 'canalId', 'canalUrl', 'grup', 'categoria', 'idioma', 'publicat', 'descripcio', 'miniatura', 'noticia', 'noticiaTitol', 'peca', 'pecaTitol', 'resum'];

// Sempre els mateixos camps i en el mateix ordre: el fitxer només canvia quan
// canvia el contingut.
export function canonic(v) {
  const out = {};
  for (const k of CAMPS) if (v[k] !== undefined && v[k] !== '') out[k] = v[k];
  return out;
}

function mateixaLlista(a, b) {
  return JSON.stringify(a.map(canonic)) === JSON.stringify(b.map(canonic));
}

function dataCurta(iso) {
  return String(iso || '').slice(0, 10).split('-').reverse().join('.');
}

export async function principal(argv = process.argv.slice(2), ara = new Date()) {
  const o = args(argv);
  const arrel = process.cwd();
  const rutaSortida = resolve(arrel, o.sortida || 'public/data/videos.json');
  const anterior = await llegeixJson(rutaSortida, {});
  const existents = Array.isArray(anterior?.videos) ? anterior.videos : [];

  if (o.candidats) {
    const dies = Number(o.dies) > 0 ? Number(o.dies) : 4;
    const limit = ara.getTime() - dies * DIA;
    const llista = existents.filter(v => Date.parse(v.publicat) >= limit);
    console.log(`Vídeos recollits dels últims ${dies} dies: ${llista.length} (actualitzat ${anterior.actualitzat || '?'})`);
    for (const v of llista) {
      console.log(`${dataCurta(v.publicat)} | ${v.id} | ${v.idioma} | ${v.canal} | ${v.titol}${v.noticia ? `  [ja lligat a ${v.noticia}]` : ''}`);
    }
    return 0;
  }

  const config = await llegeixJson(resolve(arrel, o.canals || 'automation/video-channels.json'), null);
  const { canals, exclou, errors } = validaCanals(config);
  for (const e of errors) console.warn(`::warning::${e}`);
  if (!canals.length) { console.warn('::warning::Cap canal vàlid: no es toca res.'); return 0; }

  const nous = [];
  let ok = 0;
  for (const canal of canals) {
    try {
      const xml = o.fixtures
        ? await readFile(join(resolve(arrel, o.fixtures), `${canal.id}.xml`), 'utf8')
        : await baixa(`https://www.youtube.com/feeds/videos.xml?channel_id=${canal.id}`);
      const feed = parseFeed(xml);
      // A la capçalera del RSS real, l'identificador va SENSE el prefix «UC»
      // (comprovat a la primera passada del 09.10.2026); a les entrades, amb.
      if (feed.canalId && feed.canalId.replace(/^UC/, '') !== canal.id.replace(/^UC/, '')) throw new Error(`el RSS és d'un altre canal (${feed.canalId})`);
      const triats = seleccionaEntrades(feed, canal, { ara, exclou });
      nous.push(...triats);
      ok += 1;
      console.log(`${canal.nom} («${feed.canal}»): ${feed.entrades.length} al RSS, ${triats.length} triats`);
    } catch (error) {
      console.warn(`::warning::${canal.nom}: RSS no llegit (${error.message}); se'n conserven els vídeos que ja hi havia.`);
    }
  }

  const videos = fusiona(existents, nous, { ara, exclou });
  // Les regles de categoria s'apliquen a tota la llista (també als vídeos d'abans).
  for (const v of videos) v.categoria = categoritza(v.titol, v.descripcio);
  const noticies = await carregaNoticies(resolve(arrel, o['public-dir'] || 'public'));
  const lligats = lligaVideosDeNoticies(videos, noticies);
  const assignacions = await llegeixJson(resolve(arrel, o.assignacions || 'incoming/videos-assignats.json'), []);
  // 13.12.2026: vídeos de qualsevol canal (candidats de la cerca) i peces dels col·laboradors.
  const cerca = await llegeixJson(resolve(arrel, o.cerca || '.content-state/videos-cerca.json'), {});
  const afegits = o.fixtures ? [] : await incorporaRelacionats(videos, assignacions, { candidats: candidatsDeCerca(cerca), exclou, ara });
  for (const a of afegits) console.log(`Vídeo relacionat comprovat a YouTube: ${a}`);
  const peces = new Map();
  try {
    const { totesPeces } = await import('./cerca-videos.mjs');
    for (const [k, p] of await totesPeces(resolve(arrel, o['public-dir'] || 'public'))) peces.set(k, p);
  } catch (error) { console.warn(`::warning::No s'han pogut llegir les peces dels col·laboradors (${error.message}).`); }
  const { aplicades, rebutjades } = aplicaAssignacions(videos, assignacions, noticies, peces);
  // Un vídeo relacionat que no ha quedat lligat a res no es queda a la secció /videos.
  for (let i = videos.length - 1; i >= 0; i -= 1) {
    if (videos[i].grup === 'relacionat' && !videos[i].noticia && !videos[i].peca) videos.splice(i, 1);
  }
  for (const a of aplicades) console.log(`Lligat (assignació de la sessió editorial): ${a}`);
  for (const r of rebutjades) console.warn(`::warning::Assignació rebutjada: ${r}`);
  if (lligats) console.log(`Lligats ${lligats} vídeos que ja portava una notícia publicada.`);

  if (!o['sense-miniatures'] && !o['dry-run']) {
    const n = await miniatures(videos, resolve(arrel, o.miniatures || 'public/assets/videos'));
    if (n) console.log(`Miniatures noves: ${n}`);
  } else {
    // Sense baixar res, es conserven les rutes que ja hi havia.
    for (const v of videos) {
      const prev = existents.find(e => e.id === v.id);
      if (prev?.miniatura) v.miniatura = prev.miniatura; else delete v.miniatura;
    }
  }

  console.log(`Canals llegits: ${ok}/${canals.length}. Vídeos a la llista: ${videos.length} (${videos.filter(v => v.noticia).length} lligats a una notícia, ${videos.filter(v => v.peca).length} a una peça).`);
  if (mateixaLlista(existents, videos)) { console.log('Cap canvi: no es reescriu videos.json.'); return 0; }
  if (o['dry-run']) { console.log('--dry-run: no s\'escriu res.'); return 0; }
  const sortida = {
    nota: 'GENERAT per automation/scripts/recull-videos.mjs (workflow videos.yml). No l\'editis a mà: per treure un vídeo, posa\'n l\'identificador a "exclou" d\'automation/video-channels.json.',
    actualitzat: ara.toISOString(),
    canals: canals.length,
    videos: videos.map(canonic)
  };
  await mkdir(dirname(rutaSortida), { recursive: true });
  await writeFile(rutaSortida, `${JSON.stringify(sortida, null, 1)}\n`);
  console.log(`Desat ${rutaSortida}`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  principal().then(code => process.exit(code)).catch(error => {
    console.warn(`::warning::Recollida de vídeos interrompuda: ${error?.stack || error}`);
    process.exit(0);
  });
}
