#!/usr/bin/env node

import { appendFile, copyFile, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const ASSIGNMENTS = {
  news: { variable: 'IA_NEWS', file: 'news.js' },
  radar: { variable: 'IA_RADAR', file: 'radar.js' },
  analysis: { variable: 'IA_ANALYSIS', file: 'analysis.js' },
  reflection: { variable: 'IA_REFLECTION', file: 'reflection.js' },
  dailyImage: { variable: 'IA_DAILY_IMAGE', file: 'daily-image.js' },
  // «La reflexió del dia» (des del 04.08.2026): el balanç diari que s'escriu amb
  // l'últim lot de notícies. No s'ha de confondre amb el Quadern IA setmanal
  // (reflection.js) ni amb la fotografia del dia (assets/daily-reflection-*.jpg).
  dailyReflection: { variable: 'IA_REFLEXIO_DIARIA', file: 'reflexio-diaria.js' },
  dailyReflectionArchive: { variable: 'IA_REFLEXIONS_ARXIU', file: 'reflexions-arxiu.js' },
  // Arxiu de l'anàlisi (08.09.2026). Era l'única peça de la casa que no en
  // tenia: cada peça nova sobreescrivia l'anterior i la vella desapareixia del
  // web (només en quedava una còpia a .content-state/backups/, que no és
  // pública). Els enllaços a una anàlisi moririen al cap de pocs dies.
  analysisArchive: { variable: 'IA_ANALISIS_ARXIU', file: 'analysis-arxiu.js' },
  // Arxiu del Quadern IA (24.09.2026). Mateix problema que tenia l'anàlisi: cada
  // divendres el quadern nou sobreescrivia l'anterior i el vell desapareixia del
  // web. L'arxiu es va sembrar amb les còpies de .content-state/backups/.
  reflectionArchive: { variable: 'IA_QUADERN_ARXIU', file: 'quadern-arxiu.js' }
};

// L'encàrrec demana 5-6 paràgrafs. Els límits durs són més amplis a posta: una
// peça de 4 o de 7 paràgrafs es publica igualment (amb un avís al log) en comptes
// de deixar el dia sense reflexió, que seria el pitjor resultat possible.
const REFLEXIO_PARAGRAFS_MIN = 4;
const REFLEXIO_PARAGRAFS_MAX = 8;
const REFLEXIO_ARXIU_MAX = 90;
// L'anàlisi és setmanal: 52 peces són un any llarg de portades. Es manté per
// sota de l'arxiu de reflexions a posta, perquè cada anàlisi pesa molt més i
// arxiu-analisis.html les carrega totes de cop.
const ANALISI_ARXIU_MAX = 52;
// El Quadern també és setmanal, però és un text de fons que no caduca: se'n
// guarden dos anys.
const QUADERN_ARXIU_MAX = 104;

// Titular: una idea i prou (29.11.2026). La resta va a l'entradeta.
const TITULAR_MAX_PARAULES = 16;
const REQUIRED_NEWS_FIELDS = [
  'category', 'read', 'slug', 'title', 'excerpt',
  'sourceName', 'sourceUrl', 'sourceDate', 'body'
];

// ── Memòria de la fotografia editorial del dia (14.08.2026) ──────────────────
// L'encàrrec es generava a cegues cada matí i el resultat era previsible: de les
// 29 primeres fotografies, 6 eren «un pagès amb tauleta al camp» i 6 «una persona
// gran sola a la taula de la cuina mirant una pantalla», i sis dels setze temes
// possibles no van sortir ni un sol dia. Aquest historial és la memòria que li
// faltava: `ingest-daily-image` hi apunta cada peça i la comanda `imatges-recents`
// diu a la sessió editorial què NO pot tornar a fer avui.
const IMATGES_HISTORIAL_FILE = 'daily-images.json';
const IMATGES_HISTORIAL_MAX = 120;
const IMATGES_VETO_TEMA_DIES = 12;
// 13.12.2026 (en Rafael: «estàs repetint temes que fa poc ja havien sortit:
// mecànics, recicladors, pescadors»): amb 30 i 21 dies i la comparació de la
// frase sencera, la llotja de peix i els bombers tornaven al cap de 31 dies i
// «mecànica de bicicletes» no xocava amb «mecànica i conductor d'autobús».
// Ara les finestres són de 90 i 60 dies i, a més, es vetan les PARAULES CLAU
// (oficis i llocs) dels últims 90 dies, encara que la frase sigui diferent.
const IMATGES_VETO_ESCENA_DIES = 90;
const IMATGES_VETO_SUBJECTE_DIES = 60;
const IMATGES_VETO_PARAULES_DIES = 90;
const IMATGES_LLISTA_DIES = 30;
// Paraules massa generals per vetar res: no diuen ni l'ofici ni el lloc.
const IMATGES_PARAULES_BUIDES_TEXT = `
  amb dels les els una uns unes per que sala centre equip grup tecnic tecnica client clients clienta pacient
  pacients vei veina veins infant infants alumne alumnes alumnat estudiant aprenent aprenenta jove joves gran
  home dona gent familia familiars municipal barri poble local public hospital comarcal casa nit torn
  treballador treballadores persona cap supervisor responsable oficina despatx aula pis pisos bloc nou nova
  vell petit professional practiques actes antic diferents edats donen terra base parella xarxa feina ofici
  control servei coberta adults adolescents criatura recerca suport reunions descans amateurs veterans
  ballant juvenil pare embarassada suplent auxiliar delegada voluntaria voluntaris`;

// Roda temàtica tancada. Amb 16 temes i un veto de 12 dies sempre en queden com
// a mínim quatre de lliures, i cap finestra de 13 dies no pot repetir-ne cap.
const TEMES_IMATGE = [
  'camp-i-mar',
  'ciencia',
  'ciutat',
  'cultura',
  'economia-domestica',
  'educacio',
  'esport',
  'gent-gran-i-cures',
  'industria',
  'infancia-i-adolescencia',
  'justicia-i-drets',
  'llengua',
  'medi-ambient',
  'salut',
  'seguretat-i-emergencies',
  'treball'
];

function parseArguments(argv) {
  const [command, ...tokens] = argv;
  const options = {};
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token.startsWith('--')) throw new Error(`Argument desconegut: ${token}`);
    const key = token.slice(2);
    const next = tokens[index + 1];
    if (!next || next.startsWith('--')) options[key] = true;
    else {
      options[key] = next;
      index += 1;
    }
  }
  return { command, options };
}

function editionDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function displayDate(value) {
  const [year, month, day] = value.split('-');
  return `${day}.${month}.${year}`;
}

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// Ortografia: la ç que es perd (26.10.2026). El lot del 25.10.2026 va publicar
// «…tenir més maneres de financar la inversió en IA»: l'slug va sense ç
// (`…-financar-ia`) i el mot es va copiar així al titular. Aquí es corregeixen
// soles les formes sense ç que NO són cap mot català (financar, comencar,
// llancament, capac…). Les que sí que en són («forca», «placa», «peca», «traca»,
// «avenc», «trencar») no hi han de ser mai: el corrector no ha d'inventar errors.
// La ç només va davant de a, o, u; davant de e, i és c («financen», «capaces»).
const ORTOGRAFIA_CEDILLA = (() => {
  const mapa = new Map();
  const arrels = ['finan', 'comen', 'recomen', 'avan', 'llan', 'refor', 'esfor', 'amena', 'adre'];
  const terminacions = ['ar', 'at', 'ats', 'ada', 'ades', 'ant', 'ament', 'aments', 'ava', 'aven',
    'aré', 'aràs', 'arà', 'arem', 'areu', 'aran', 'aria', 'arien', 'à', 'aren', 'a', 'o'];
  for (const arrel of arrels) {
    for (const t of terminacions) mapa.set(`${arrel}c${t}`, `${arrel}ç${t}`);
  }
  for (const [sense, amb] of [
    ['capac', 'capaç'], ['capacos', 'capaços'], ['incapac', 'incapaç'], ['incapacos', 'incapaços'],
    ['eficac', 'eficaç'], ['eficacos', 'eficaços'], ['ineficac', 'ineficaç'], ['ineficacos', 'ineficaços'],
    ['veloc', 'veloç'], ['velocos', 'veloços'], ['esforc', 'esforç'], ['esforcos', 'esforços'],
    ['comerc', 'comerç']
  ]) mapa.set(sense, amb);
  return mapa;
})();
// Mot sencer: ni enganxat a lletres, xifres, punt volat o apòstrof, ni dins d'un
// slug, una ruta o un paràmetre (les URL es deixen intactes més avall).
const ORTOGRAFIA_RE = new RegExp(
  `(?<![\\p{L}\\p{N}_·/\\-=?&#.])(${[...ORTOGRAFIA_CEDILLA.keys()].sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\p{N}_·/\\-])`,
  'giu'
);

function ambMajuscules(original, correccio) {
  if (original === original.toLocaleUpperCase('ca') && original !== original.toLocaleLowerCase('ca')) {
    return correccio.toLocaleUpperCase('ca');
  }
  if (original[0] !== original[0].toLocaleLowerCase('ca')) {
    return correccio[0].toLocaleUpperCase('ca') + correccio.slice(1);
  }
  return correccio;
}

// Retorna el text corregit i la llista de canvis («financar → finançar»).
function corregeixOrtografia(text) {
  const canvis = [];
  if (typeof text !== 'string' || !text) return { text, canvis };
  const corregit = text.split(/(https?:\/\/\S+)/).map((tros, index) => index % 2 ? tros : tros.replace(ORTOGRAFIA_RE, mot => {
    const correccio = ambMajuscules(mot, ORTOGRAFIA_CEDILLA.get(mot.toLocaleLowerCase('ca')));
    canvis.push(`${mot} → ${correccio}`);
    return correccio;
  })).join('');
  return { text: corregit, canvis };
}

const ORTOGRAFIA_CAMPS = ['title', 'excerpt', 'body', 'summary', 'detail'];

// Aplica la correcció als camps de text d'una notícia (o d'un senyal del radar).
function corregeixOrtografiaPeca(story) {
  const canvis = [];
  if (!story || typeof story !== 'object') return canvis;
  for (const camp of ORTOGRAFIA_CAMPS) {
    if (typeof story[camp] !== 'string') continue;
    const resultat = corregeixOrtografia(story[camp]);
    if (resultat.canvis.length) {
      story[camp] = resultat.text;
      canvis.push(...resultat.canvis);
    }
  }
  return canvis;
}

// Clau comparable per als eixos de la fotografia del dia: sense accents, en
// minúscules i amb guions. «Gent gran i cures» i «gent-gran-i-cures» són el mateix.
function claveu(value) {
  return normalizeText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Dies de diferència entre dues dates AAAA-MM-DD (positiu si la segona és anterior).
// Arrels de les paraules clau d'un escenari o subjecte: «mecànica», «mecànics»
// i «mecànic» donen «mecanic»; «triadores» dona «triador». Es descarten les
// paraules curtes i les massa generals (IMATGES_PARAULES_BUIDES).
const arrelDe = paraula => paraula.replace(/(es|s)$/, '').replace(/[ae]$/, '');
const IMATGES_PARAULES_BUIDES = new Set(IMATGES_PARAULES_BUIDES_TEXT.trim().split(/\s+/).map(arrelDe));
function arrelsClau(value) {
  return [...new Set(claveu(value).split('-')
    .filter(paraula => paraula.length >= 4)
    .map(arrelDe)
    .filter(arrel => arrel.length >= 3 && !IMATGES_PARAULES_BUIDES.has(arrel)))];
}

// Paraules clau gastades: arrel → { forma, dates } dels últims `dies` dies.
function paraulesGastades(items, avui, dies) {
  const mapa = new Map();
  for (const item of items) {
    if (diesEnrere(avui, item.date) > dies || diesEnrere(avui, item.date) < 0) continue;
    for (const text of [item.escenari, item.subjecte]) {
      for (const paraula of claveu(text).split('-')) {
        const [arrel] = arrelsClau(paraula);
        if (!arrel) continue;
        const entrada = mapa.get(arrel) || { forma: paraula, dates: [] };
        if (!entrada.dates.includes(item.date)) entrada.dates.push(item.date);
        mapa.set(arrel, entrada);
      }
    }
  }
  return mapa;
}

function diesEnrere(referencia, data) {
  const a = Date.parse(`${referencia}T00:00:00Z`);
  const b = Date.parse(`${data}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.POSITIVE_INFINITY;
  return Math.round((a - b) / 86400000);
}

function parsePayload(text, expectedType) {
  const source = text.trim();
  if (!source) throw new Error('El fitxer rebut és buit.');
  try {
    return JSON.parse(source);
  } catch {
    const opening = expectedType === 'news' || expectedType === 'radar' ? '[' : '{';
    const closing = expectedType === 'news' || expectedType === 'radar' ? ']' : '}';
    const start = source.indexOf(opening);
    const end = source.lastIndexOf(closing);
    if (start === -1 || end <= start) throw new Error('No s’ha trobat cap bloc JSON vàlid.');
    try {
      return JSON.parse(source.slice(start, end + 1));
    } catch (error) {
      throw new Error(`El JSON no és vàlid: ${error.message}`);
    }
  }
}

function ensureWebUrl(value, field, index) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
  } catch {
    throw new Error(`Notícia ${index + 1}: ${field} ha de ser una URL http(s).`);
  }
}

function validateNews(payload) {
  const items = Array.isArray(payload) ? payload : payload?.items;
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('El lot ha de contenir almenys una notícia.');
  }
  if (items.length > 20) throw new Error('Un lot no pot contenir més de 20 notícies.');

  const seenSlugs = new Set();
  return items.map((raw, index) => {
    const item = {};
    for (const field of REQUIRED_NEWS_FIELDS) {
      item[field] = normalizeText(raw?.[field]);
      if (!item[field]) throw new Error(`Notícia ${index + 1}: falta el camp ${field}.`);
    }
    // La ç perduda (26.10.2026): es corregeix sola i se n'avisa al registre.
    // Com que validateNews també repassa les notícies acumulades del dia, un
    // lot nou arregla les dels lots anteriors. L'slug no es toca mai.
    const ortografia = corregeixOrtografiaPeca(item);
    if (ortografia.length) {
      process.stdout.write(`AVÍS: ortografia corregida a «${item.slug}»: ${[...new Set(ortografia)].join(', ')}.\n`);
    }
    // Titulars llargs (29.11.2026, en Rafael els troba confusos): no bloqueja,
    // però en deixa constància al registre perquè es vegi el patró.
    const paraulesTitular = item.title.split(/\s+/).filter(Boolean).length;
    if (paraulesTitular > TITULAR_MAX_PARAULES) {
      process.stdout.write(`AVÍS: titular llarg (${paraulesTitular} paraules, màxim ${TITULAR_MAX_PARAULES}) a «${item.slug}».\n`);
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.slug)) {
      throw new Error(`Notícia ${index + 1}: l’slug només pot contenir minúscules, xifres i guions.`);
    }
    if (seenSlugs.has(item.slug)) throw new Error(`Slug duplicat dins del lot: ${item.slug}.`);
    seenSlugs.add(item.slug);
    ensureWebUrl(item.sourceUrl, 'sourceUrl', index);
    // Categoria territorial (18.10.2026): CATALUNYA, COMUNITAT VALENCIANA,
    // ILLES BALEARS, ANDORRA o CATALUNYA NORD segons el lloc real de la notícia.
    // Com que validateNews també repassa les notícies acumulades del dia, un lot
    // nou corregeix les dels lots anteriors.
    item.category = categoriaTerritorial(item);
    // La imatge és opcional (la portada gestiona targetes sense imatge),
    // però si hi és, ha de ser una URL o una ruta web vàlida.
    const image = normalizeText(raw?.image);
    if (image) {
      if (!/^(https?:\/\/|\.\/|\/)/.test(image)) {
        throw new Error(`Notícia ${index + 1}: image ha de ser una URL o ruta web.`);
      }
      item.image = image;
    }
    // Crèdit d'una fotografia real amb llicència (27.09.2026). Només el posa
    // automation/scripts/fotos-llicencia.py, que desa aquestes fotos com a
    // <slug>-AAAAMMDD-foto.jpg. Si la imatge no porta aquest sufix és una
    // il·lustració generada amb IA i el crèdit es descarta: mai no es publica
    // «Foto: …» damunt d'una imatge inventada. `imageFetch` és intern de
    // l'script i no passa mai d'aquí.
    const imageCredit = normalizeText(raw?.imageCredit);
    const imageLicense = normalizeText(raw?.imageLicense);
    if (item.image && imageCredit && imageLicense && /-foto\.(jpe?g|webp)$/i.test(item.image)) {
      item.imageCredit = imageCredit.slice(0, 120);
      item.imageLicense = imageLicense.slice(0, 40);
      const imageSourceUrl = normalizeText(raw?.imageSourceUrl);
      if (/^https?:\/\//.test(imageSourceUrl)) item.imageSourceUrl = imageSourceUrl;
    }
    // Encaminament opcional entre seccions (camp intern, no forma part del
    // contracte públic IA_NEWS). Per defecte (absent o "senyal"): la notícia va
    // al feed "El senyal d'avui" i, si té context local, també es deriva al
    // radar català. Amb "radar": va NOMÉS al radar i no apareix mai al feed
    // principal ni a l'hemeroteca (des del 15.10.2026, només per a notícies dels
    // territoris de parla catalana; vegeu entraAlRadar).
    const seccio = normalizeText(raw?.seccio).toLocaleLowerCase('ca');
    if (seccio) {
      if (seccio !== 'radar' && seccio !== 'senyal' && seccio !== 'catalunya') {
        throw new Error(`Notícia ${index + 1}: seccio només pot ser "radar", "senyal" o "catalunya".`);
      }
      // "catalunya" (01.10.2026): la notícia va al feed com qualsevol altra i,
      // a més, entra al radar encara que el titular no porti cap terme de
      // LOCAL_TERMS (n'hi ha prou que el cos n'esmenti algun: vegeu
      // entraAlRadar, 15.10.2026). Motiu: el 29 i el 30.09.2026 dues peces catalanes
      // («El Govern vol prohibir la IA...» i «Interior defensa la IA... Mossos»)
      // no es van derivar al radar perquè «Govern», «Interior» i «Mossos» no hi
      // eren. La llista de termes no pot preveure-ho tot; qui escriu el lot sí.
      // "senyal" explícit (15.10.2026): només al feed, MAI al radar, encara que
      // el titular digui «Catalunya». Serveix per als estudis i rànquings
      // estatals on Catalunya només és un dels territoris mesurats (cas real:
      // l'estudi del BBVA sobre Madrid i Catalunya, 27.09.2026).
      if (seccio === 'radar' || seccio === 'catalunya' || seccio === 'senyal') item.seccio = seccio;
    }
    // Etiqueta temàtica derivada (03.10.2026): les notícies sobre centres de
    // dades, supercomputadors i gigafactories d'IA porten "etiquetes":
    // ["centres-de-dades"]. La fan servir /centres-de-dades (fil de darreres
    // notícies) i article.php (enllaç al mapa). És un camp additiu: no canvia
    // res del que ja llegeixen la portada i les altres pàgines.
    if (DATA_CENTER_RE.test(`${item.title} ${item.excerpt} ${item.slug.replace(/-/g, ' ')}`)) {
      item.etiquetes = ['centres-de-dades'];
    }
    // Vídeo associat (prova pilot des del 06.10.2026). Camp opcional i additiu.
    // Només passa si automation/scripts/videos.mjs l'ha comprovat a YouTube
    // (`verificat`): el sandbox editorial no hi arriba i un vídeo inexistent,
    // privat o amb la inserció desactivada deixaria un reproductor trencat.
    // Un vídeo dolent no atura MAI el lot: simplement es descarta.
    const video = normalizeVideo(raw?.video);
    if (video) item.video = video;
    return item;
  });
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

// Extreu l'identificador d'11 caràcters d'una URL de YouTube (watch, youtu.be,
// shorts, embed, live) o l'accepta tal qual si ja ho és.
function youtubeId(value) {
  const text = normalizeText(value);
  if (!text) return '';
  if (YOUTUBE_ID_RE.test(text)) return text;
  let url;
  try { url = new URL(text); } catch { return ''; }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  let id = '';
  if (host === 'youtu.be') id = url.pathname.split('/')[1] || '';
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = url.searchParams.get('v') || '';
    const match = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
    if (!id && match) id = match[1];
  }
  return YOUTUBE_ID_RE.test(id) ? id : '';
}

function normalizeVideo(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = youtubeId(raw.id) || youtubeId(raw.url);
  const verificat = normalizeText(raw.verificat);
  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(verificat)) return null;
  const video = { id, verificat };
  const titol = normalizeText(raw.titol);
  const canal = normalizeText(raw.canal);
  const canalUrl = normalizeText(raw.canalUrl);
  const idioma = normalizeText(raw.idioma).toLowerCase();
  const resum = normalizeText(raw.resum);
  if (titol) video.titol = titol.slice(0, 200);
  if (canal) video.canal = canal.slice(0, 100);
  if (/^https:\/\/(www\.)?youtube\.com\//.test(canalUrl)) video.canalUrl = canalUrl;
  video.idioma = /^[a-z]{2}$/.test(idioma) ? idioma : 'en';
  if (resum) video.resum = resum.slice(0, 600);
  return video;
}

function validateEditorial(type, payload) {
  if (!payload || Array.isArray(payload) || typeof payload !== 'object') {
    throw new Error(`${type} ha de ser un objecte JSON.`);
  }
  if (!normalizeText(payload.title)) throw new Error(`${type}: falta title.`);
  if (type === 'analysis' && !normalizeText(payload.excerpt)) {
    throw new Error('analysis: falta excerpt.');
  }
  if (type === 'reflection') {
    if (!normalizeText(payload.dek)) throw new Error('reflection: falta dek.');
    if (!Array.isArray(payload.body) || payload.body.length < 2 || payload.body.some(item => !normalizeText(item))) {
      throw new Error('reflection: body ha de contenir almenys dos paràgrafs.');
    }
  }
  return payload;
}

function validateDailyImage(payload) {
  if (!payload || Array.isArray(payload) || typeof payload !== 'object') {
    throw new Error('daily-image ha de ser un objecte JSON.');
  }
  const required = ['date', 'image', 'alt', 'kicker', 'title', 'caption', 'credit'];
  const item = Object.fromEntries(required.map(field => [field, normalizeText(payload[field])]));
  for (const field of required) {
    if (!item[field]) throw new Error(`daily-image: falta ${field}.`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date)) throw new Error('daily-image: date ha de tenir el format AAAA-MM-DD.');
  if (!/^(https?:\/\/|\.\/|\/)/.test(item.image)) throw new Error('daily-image: image ha de ser una URL o ruta web.');
  if (item.alt.length < 25) throw new Error('daily-image: alt ha de descriure la fotografia.');
  // Els tres eixos de l'antirepetició. Són OPCIONALS a posta: si un dia falten,
  // la fotografia es publica igualment (i queda apuntada a l'historial amb el
  // titular i l'alt), perquè deixar la portada sense imatge seria pitjor que
  // perdre una entrada de la memòria. El que sí que es fa és queixar-se al log.
  for (const eix of ['tema', 'escenari', 'subjecte']) {
    const valor = normalizeText(payload[eix]);
    if (valor) item[eix] = valor;
    else process.stderr.write(`daily-image: avís — falta el camp "${eix}"; l'antirepetició en surt debilitada.\n`);
  }
  if (item.tema && !TEMES_IMATGE.includes(claveu(item.tema))) {
    process.stderr.write(`daily-image: avís — el tema "${item.tema}" no és a la roda temàtica (${TEMES_IMATGE.join(', ')}).\n`);
  }
  // Text associat opcional per a la pàgina "La imatge del dia"; conserva els paràgrafs.
  const body = String(payload.body ?? '')
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map(paragraph => paragraph.trim())
    .filter(Boolean)
    .join('\n\n');
  if (body) item.body = body;
  return item;
}

// «La reflexió del dia»: balanç del dia escrit a partir de les notícies del dia.
// Camps: date (AAAA-MM-DD), title, dek, body (paràgrafs) i, opcionalment, read i
// signals (les notícies del dia en què es basa, per enllaçar-les des de la peça).
function validateDailyReflection(payload) {
  if (!payload || Array.isArray(payload) || typeof payload !== 'object') {
    throw new Error('reflexió del dia ha de ser un objecte JSON.');
  }
  const date = normalizeText(payload.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('reflexió del dia: date ha de tenir el format AAAA-MM-DD.');
  }
  const title = normalizeText(payload.title);
  const dek = normalizeText(payload.dek);
  if (!title) throw new Error('reflexió del dia: falta title.');
  if (!dek) throw new Error('reflexió del dia: falta dek.');
  const body = (Array.isArray(payload.body)
    ? payload.body.map(normalizeText)
    : String(payload.body ?? '').replace(/\r\n/g, '\n').split(/\n{2,}/).map(part => part.trim())
  ).filter(Boolean);
  if (body.length < REFLEXIO_PARAGRAFS_MIN) {
    throw new Error(`reflexió del dia: body ha de tenir com a mínim ${REFLEXIO_PARAGRAFS_MIN} paràgrafs.`);
  }
  if (body.length > REFLEXIO_PARAGRAFS_MAX) {
    throw new Error(`reflexió del dia: body no pot passar de ${REFLEXIO_PARAGRAFS_MAX} paràgrafs.`);
  }
  const item = { date, title, dek, body };

  // Senyals del dia: les notícies en què es basa la reflexió. `slug` enllaça amb
  // article.php; `url` només s'admet si és http(s). Un senyal sense títol s'ignora.
  const signals = (Array.isArray(payload.signals) ? payload.signals : [])
    .map(signal => {
      if (!signal || typeof signal !== 'object') return null;
      const signalTitle = normalizeText(signal.title);
      if (!signalTitle) return null;
      const slug = normalizeText(signal.slug);
      const url = normalizeText(signal.url);
      const entry = { title: signalTitle };
      if (/^[a-z0-9-]+$/.test(slug)) entry.slug = slug;
      else if (/^https?:\/\//.test(url)) entry.url = url;
      return entry;
    })
    .filter(Boolean)
    .slice(0, 6);
  if (signals.length) item.signals = signals;

  const words = body.join(' ').split(/\s+/).filter(Boolean).length;
  item.read = normalizeText(payload.read) || `${Math.max(2, Math.round(words / 200))} MIN`;
  item.words = words;
  return item;
}

function mergeNews(incoming, previous, limit) {
  const merged = [];
  const slugs = new Set();
  const urls = new Set();
  for (const item of [...incoming, ...previous]) {
    const url = item.sourceUrl.toLocaleLowerCase('ca');
    if (slugs.has(item.slug) || urls.has(url)) continue;
    slugs.add(item.slug);
    urls.add(url);
    merged.push(item);
    if (merged.length === limit) break;
  }
  return merged;
}

// Coincidència de paraula completa: evita falsos positius per subcadena, com ara
// 'vic' dins "vicepresident", 'bsc' dins "subscripcions" o 'reus' dins "correus".
// Les fronteres es defineixen amb lletres unicode (accents inclosos) i xifres, de
// manera que els termes accentuats ("català", "mataró") també hi funcionen bé.
function wholeWord(term) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu');
}

// Lloc de la targeta del radar. Des del 15.10.2026 cobreix tots els territoris
// de parla catalana i mira primer el titular i l'entradeta i després el cos:
// abans es mirava tot junt i, si no hi havia cap ciutat catalana, posava
// «Catalunya» per defecte (la valenciana iPronics va sortir com a «Catalunya»).
const RADAR_PLACES = ['Barcelona', 'Girona', 'Lleida', 'Tarragona', 'Mataró', 'Flix', 'Sabadell', 'Terrassa', 'Manresa', 'Reus',
  'València', 'Alacant', 'Castelló', 'Elx', 'Palma', 'Mallorca', 'Menorca', 'Eivissa', 'Andorra', 'Perpinyà', "l'Alguer"];
const RADAR_REGIONS = [
  ['Comunitat Valenciana', ['comunitat valenciana', 'valencià', 'valenciana', 'valencians', 'valencianes', 'gandia', 'alcoi', 'benidorm', 'sagunt', 'uji', 'umh', 'vrain', 'valgrai', 'à punt']],
  ['Illes Balears', ['illes balears', 'balears', 'balear', 'formentera', 'uib', 'ib3', 'parcbit']],
  ['Catalunya Nord', ['catalunya nord']],
  ['la Franja', ['franja de ponent']]
];
function detectPlace(story) {
  for (const text of [`${story.title} ${story.excerpt}`, `${story.body || ''}`]) {
    const place = RADAR_PLACES.find(name => wholeWord(name).test(text));
    if (place) return place;
    const region = RADAR_REGIONS.find(([, terms]) => terms.some(term => wholeWord(term).test(text)));
    if (region) return region[0];
  }
  return 'Catalunya';
}

// ── Categoria territorial de la notícia (18.10.2026, decisió d'en Rafael) ─────
// L'etiqueta de categoria que es veu a «Totes les notícies d'avui» (i a la
// pàgina de l'article i a l'hemeroteca) distingeix el territori: CATALUNYA,
// COMUNITAT VALENCIANA, ILLES BALEARS, ANDORRA i CATALUNYA NORD. Cas real:
// «Altea fa parlar amb IA el seu guerrer ibèric…» (18.10.2026) va sortir com a
// CATALUNYA. Només es toquen les notícies que el lot ja ha marcat amb una
// categoria territorial; una notícia de CIÈNCIA feta a València continua sent
// CIÈNCIA. Mateixa regla que LOCAL_TERMS: només noms inconfusibles. Els adjectius
// de llengua («català», «catalana») NO compten per a Catalunya, perquè una
// notícia valenciana o balear pot dir «en català» o «territoris de parla
// catalana»; tampoc 'palma' sola, 'rosselló', 'paterna' ni 'valencia' sense accent.
const TERRITORIS_CATEGORIA = [
  ['COMUNITAT VALENCIANA', ['comunitat valenciana', 'generalitat valenciana', 'valència', 'valencià', 'valenciana', 'valencians', 'valencianes',
    'alacant', 'alicante', 'castelló', 'castellón', 'elx', 'elche', 'gandia', 'alcoi', 'benidorm', 'sagunt', 'altea', 'dénia', 'xàbia', 'xàtiva',
    'ontinyent', 'torrevella', 'oriola', 'vila-real', 'burjassot', 'la vila joiosa', 'marina baixa', 'marina alta', 'la safor',
    'universitat d\'alacant', 'universitat de valència', 'politècnica de valència', 'uji', 'umh', 'vrain', 'valgrai', 'ellis alicante',
    'distrito digital', 'à punt', 'picassent', 'vara de quart', 'catadau']],
  ['ILLES BALEARS', ['illes balears', 'balears', 'balear', 'mallorca', 'mallorquí', 'mallorquina', 'mallorquins', 'mallorquines', 'menorca', 'menorquí',
    'menorquina', 'eivissa', 'ibiza', 'eivissenc', 'eivissenca', 'formentera', 'manacor', 'inca', 'sóller', 'maó', 'uib', 'ib3', 'parcbit', 'fundació bit']],
  ['ANDORRA', ['andorra', 'andorrà', 'andorrana', 'andorrans', 'andorranes', 'escaldes-engordany', 'escaldes', 'encamp', 'la massana', 'ordino',
    'canillo', 'sant julià de lòria']],
  ['CATALUNYA NORD', ['catalunya nord', 'perpinyà', 'upvd', 'universitat de perpinyà', 'pirineus orientals']],
  ['CATALUNYA', ['catalunya', 'catalans', 'catalanes', 'govern català', 'barcelona', 'bcn', 'mossos',
    'girona', 'lleida', 'tarragona', 'mataró', 'sabadell', 'terrassa', 'manresa', 'reus', 'badalona', 'hospitalet', 'granollers', 'igualada', 'vic',
    'flix', 'móra la nova', 'cerdanyola', 'bsc', 'upc', 'uab', 'urv', 'upf', 'uoc', 'udg', 'udl', 'eurecat', 'i2cat', 'tv3', '3cat', 'marenostrum', 'mare nostrum']]
];
const TERRITORIS_RE = TERRITORIS_CATEGORIA.map(([nom, termes]) => [
  nom,
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${termes.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}])`, 'giu')
]);
// Grafies alternatives que pot escriure el lot: totes acaben en l'etiqueta canònica.
const CATEGORIES_TERRITORIALS = new Map([
  ['CATALUNYA', 'CATALUNYA'], ['COMUNITAT VALENCIANA', 'COMUNITAT VALENCIANA'], ['PAÍS VALENCIÀ', 'COMUNITAT VALENCIANA'],
  ['VALÈNCIA', 'COMUNITAT VALENCIANA'], ['ILLES BALEARS', 'ILLES BALEARS'], ['BALEARS', 'ILLES BALEARS'], ['MALLORCA', 'ILLES BALEARS'],
  ['ANDORRA', 'ANDORRA'], ['CATALUNYA NORD', 'CATALUNYA NORD']
]);

function territoriDelText(text) {
  const net = String(text || '');
  const punts = TERRITORIS_RE.map(([nom, re]) => {
    // «Catalunya Nord» no compta també com a «Catalunya».
    const font = nom === 'CATALUNYA' ? net.replace(/catalunya nord/giu, ' ') : net;
    return [nom, (font.match(re) || []).length];
  }).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (!punts.length) return null;
  if (punts.length > 1 && punts[0][1] === punts[1][1]) return null; // empat: no es decideix
  return punts[0][0];
}

// Retorna la categoria que ha de portar la notícia. Si no és territorial, la
// deixa tal com és. Si ho és, mana el que diuen el titular i l'entradeta; si no
// decideixen, el cos; i si tampoc, es queda la que ha posat el lot.
function categoriaTerritorial(story) {
  const donada = CATEGORIES_TERRITORIALS.get(String(story.category || '').toLocaleUpperCase('ca'));
  if (!donada) return story.category;
  return territoriDelText(`${story.title} ${story.excerpt}`)
    || territoriDelText(story.body)
    || donada;
}

function radarCategory(story) {
  const category = story.category.toLocaleUpperCase('ca');
  if (/RECERCA|CIÈNCIA|UNIVERSITAT/.test(category)) return 'RECERCA';
  if (/EMPRESA|MERCAT|NEGOCI|STARTUP/.test(category)) return 'EMPRESA';
  if (/GOVERN|POLÍT|REGUL/.test(category)) return 'POLÍTIQUES';
  if (/EDUC/.test(category)) return 'EDUCACIÓ';
  if (/SEGUR|CIBER/.test(category)) return 'SEGURETAT';
  return 'IA I SOCIETAT';
}

// Termes que identifiquen una notícia d'àmbit català: topònims, institucions i
// EMPRESES/ENTITATS catalanes amb nom propi inconfusible. Les empreses hi són
// perquè una notícia corporativa ("CaixaBank crea una unitat de...") sovint no
// esmenta cap topònim al títol ni al resum, i sense això no es derivava al
// radar (va passar el 24.07.2026 amb CaixaBank). Només noms que no poden
// aparèixer per casualitat en una notícia global.
// Mateix criteri que IACAT_CD_TEMA de public/inc/centres-dades.php: si en toques
// un, toca l'altre.
const DATA_CENTER_RE = /(centres? de (processament de )?dades|\bCPDs?\b|data ?cent(er|re)s?|megacentres? de dades|macrocentres? de dades|gigafactori(a|es) d.IA|supercomputador(s|es)?|superordinadors?|marenostrum|fàbriques? d.IA|ai factory|campus de dades)/iu;

const LOCAL_TERMS = [
  'catalunya', 'català', 'catalana', 'catalanes', 'països catalans', 'barcelona', 'bcn', 'mossos', 'mossos d\'esquadra', 'girona', 'lleida', 'tarragona', 'mataró', 'flix', 'sabadell', 'terrassa', 'manresa', 'reus', 'badalona', 'hospitalet', 'vic', 'granollers', 'igualada', 'generalitat', 'aina', 'softcatalà', 'bsc', 'upc', 'uab', 'ub', 'urv',
  'caixabank', 'fundació la caixa', 'criteriacaixa', 'banc sabadell', 'grifols', 'cellnex', 'fluidra', 'seat', 'cupra', 'esade', 'uoc', 'upf', 'udg', 'udl', 'eurecat', 'submer', 'openchip', 'i2cat', 'mobile world congress', 'mwc', 'tv3', '3cat', 'mare nostrum', 'marenostrum',
  // Centres de dades als territoris (03.10.2026): municipis i projectes amb nom
  // propi de public/data/centres-dades.json. Només noms inconfusibles; els
  // termes genèrics («centre de dades», «MW», «moratòria») NO van aquí, perquè
  // colarien al radar notícies de Texas o de Mongòlia: van a DATA_CENTER_RE.
  'móra la nova', 'parc de l\'alba', 'cerdanyola', 'òdena', 'alcarràs', 'molins de rei', 'sant adrià de besòs',
  'sant fruitós de bages', 'montmeló', 'viladecans', 'santa bàrbara del montsià', 'picassent', 'sagunt', 'vara de quart',
  'catadau', 'parcbit', 'valgrai', 'andorra telecom', 'csuc', 'ponentia', 'quetta data centers', 'nxn data centers',
  'oxigen data center', 'digital valley comunitat valenciana',
  // Resta dels territoris de parla catalana (15.10.2026, decisió d'en Rafael:
  // el radar català és dels territoris, no només de Catalunya). Mateixa regla:
  // només noms inconfusibles. NO hi van 'valencia' sense accent (l'investigador
  // del BSC Alfonso Valencia, el castellà), 'palma' sola, 'rosselló' ni 'fraga'
  // (cognoms freqüents) ni 'upv' (també és la del País Basc).
  'comunitat valenciana', 'valència', 'valencià', 'valenciana', 'valencians', 'valencianes', 'alacant', 'castelló', 'elx', 'gandia', 'alcoi', 'benidorm',
  'universitat de valència', 'universitat politècnica de valència', 'universitat d\'alacant', 'uji', 'umh', 'vrain', 'à punt',
  'illes balears', 'balears', 'balear', 'mallorca', 'menorca', 'eivissa', 'formentera', 'palma de mallorca', 'uib', 'ib3',
  'andorra', 'andorrà', 'andorrana', 'andorrans', 'perpinyà', 'catalunya nord', 'franja de ponent', 'alguer'
];

// Els termes de LOCAL_TERMS han de ser INCONFUSIBLES: la comparació no distingeix
// majúscules, així que un terme que també sigui una paraula corrent del català
// cola notícies globals al radar. El 30.07.2026 hi va entrar una notícia de Meta
// perquè el titular deia que l'aposta per la IA «asseca la caixa» (la tresoreria)
// i la llista contenia 'la caixa'. Substituït per 'fundació la caixa'. Abans
// d'afegir cap terme nou, pregunta't si podria sortir per casualitat en una
// notícia internacional.
function isLocalStory(story, { ambCos = false } = {}) {
  // L'slug també compta: sovint porta el nom de l'entitat encara que el títol
  // s'hagi escurçat. El cos NO s'inclou per defecte per evitar falsos positius
  // (una notícia global que esmenta Barcelona de passada no és local). Només
  // s'inclou (ambCos) per comprovar les peces que qui escriu el lot ja ha
  // marcat com a locals amb seccio "radar" o "catalunya".
  const haystack = `${story.category} ${story.title} ${story.excerpt} ${(story.slug || '').replace(/-/g, ' ')}${ambCos ? ` ${story.body || ''}` : ''}`;
  return LOCAL_TERMS.some(term => wholeWord(term).test(haystack));
}

// Entra al radar? (15.10.2026) Les peces marcades "radar" o "catalunya" hi
// entren si esmenten algun terme local en qualsevol lloc, també al cos (així hi
// continuen entrant les que només diuen «el Govern» al titular). Les que no en
// porten cap enlloc no són dels territoris: entre el 22.09 i el 14.10.2026 el
// radar va publicar com a «Catalunya» el Pla IA360 de la Moncloa, els ajuts
// estatals, una enquesta a CIOs espanyols i el BBVA i Poppy, tots marcats
// "radar". Les no marcades hi entren, com sempre, pel titular, l'entradeta o l'slug.
function entraAlRadar(story) {
  if (story.seccio === 'senyal') return false;
  if (story.seccio === 'radar' || story.seccio === 'catalunya') {
    if (isLocalStory(story, { ambCos: true })) return true;
    console.warn(`Radar: «${story.title}» (seccio "${story.seccio}") no esmenta cap lloc ni entitat dels territoris de parla catalana; no entra al radar.`);
    return false;
  }
  return isLocalStory(story);
}

// Deriva senyals de radar de les notícies dels territoris de parla catalana del
// dia: les que porten un terme local al titular, l'entradeta o l'slug, i les
// marcades amb seccio "radar" o "catalunya" que n'esmentin algun (vegeu
// entraAlRadar). Les notícies globals i estatals no s'hi disfressen mai de locals.
function deriveRadar(items, date) {
  return items.filter(entraAlRadar).map(story => ({
    place: detectPlace(story),
    category: radarCategory(story),
    date: displayDate(date),
    title: story.title,
    summary: story.excerpt,
    detail: story.body,
    source: story.sourceName,
    url: story.sourceUrl,
    // 11.10.2026: el radar conserva la fotografia de la notícia (i el crèdit,
    // si és una foto real amb llicència) perquè la targeta porti miniatura.
    // `_slug` és intern: serveix per enllaçar la imatge si el lot no porta
    // el camp `image`, i s'esborra abans d'escriure radar.js.
    ...(story.image ? { image: story.image } : {}),
    ...(story.imageCredit ? { imageCredit: story.imageCredit, imageLicense: story.imageLicense } : {}),
    ...(story.imageSourceUrl ? { imageSourceUrl: story.imageSourceUrl } : {}),
    // 15.10.2026: `slug` (públic) diu on és la pàgina pròpia de la notícia a
    // article.php, perquè els correus i el web hi puguin enllaçar directament.
    // Les peces del feed la tenen a l'hemeroteca; les radar-only, a
    // data/radar-arxiu.json (vegeu ingestNews).
    ...(story.slug ? { slug: story.slug } : {}),
    _slug: story.slug
  }));
}

// Combina els senyals nous amb els que ja hi havia a radar.js:
// els nous al davant, sense duplicats per URL ni per títol, fins a `limit`.
function mergeRadar(incoming, previous, limit = 8) {
  const merged = [];
  const urls = new Set();
  const titles = new Set();
  for (const item of [...incoming, ...previous]) {
    const url = normalizeText(item?.url).toLocaleLowerCase('ca');
    const title = normalizeText(item?.title).toLocaleLowerCase('ca');
    if (!title) continue;
    if ((url && urls.has(url)) || titles.has(title)) continue;
    if (url) urls.add(url);
    titles.add(title);
    merged.push(item);
    if (merged.length === limit) break;
  }
  return merged;
}

// Llegeix un fitxer públic `window.X = [...]` i en retorna el valor JSON.
async function readAssignment(path, opening = '[', closing = ']', fallback = []) {
  if (!(await exists(path))) return fallback;
  try {
    const text = await readFile(path, 'utf8');
    const start = text.indexOf(opening);
    const end = text.lastIndexOf(closing);
    if (start === -1 || end <= start) return fallback;
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return fallback;
  }
}

// En canviar de dia, l'edició anterior s'afegeix a l'hemeroteca pública
// (public/data/arxiu.json, format {editions: [{date, items}]}) si no hi és.
async function archivePreviousEdition(publicDir, previousState, newDate) {
  const previousDate = previousState?.editionDate;
  const previousItems = Array.isArray(previousState?.items) ? previousState.items : [];
  if (!previousDate || previousDate === newDate || previousItems.length === 0) return false;
  const arxiuPath = join(publicDir, 'data', 'arxiu.json');
  const arxiu = await readJson(arxiuPath, { editions: [] });
  if (!Array.isArray(arxiu.editions)) arxiu.editions = [];
  const label = displayDate(previousDate);
  if (arxiu.editions.some(edition => edition?.date === label)) return false;
  arxiu.editions.unshift({ date: label, items: previousItems });
  await atomicWrite(arxiuPath, `${JSON.stringify(arxiu, null, 2)}\n`);
  return true;
}

function serializeAssignment(variable, value) {
  return `window.${variable} = ${JSON.stringify(value, null, 2)};\n`;
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function readJson(path, fallback) {
  if (!(await exists(path))) return fallback;
  return JSON.parse(await readFile(path, 'utf8'));
}

async function atomicWrite(path, content) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = join(dirname(path), `.${basename(path)}.${process.pid}.tmp`);
  await writeFile(temporary, content, 'utf8');
  await rename(temporary, path);
}

async function backupFile(path, backupDir, label) {
  if (!(await exists(path))) return;
  await mkdir(backupDir, { recursive: true });
  await copyFile(path, join(backupDir, `${label}-${Date.now()}-${basename(path)}`));
}

async function ingestNews(options) {
  if (!options.input) throw new Error('Falta --input amb el lot generat per Claude.');
  const publicDir = resolve(options['public-dir'] || '.');
  const stateDir = resolve(options['state-dir'] || '.content-state');
  const target = Number(options.target || 20);
  if (!Number.isInteger(target) || target < 5 || target > 50) throw new Error('--target ha de ser entre 5 i 50.');
  const date = options.date || editionDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('--date ha de tenir el format AAAA-MM-DD.');

  const inputText = await readFile(resolve(options.input), 'utf8');
  // Notícies retirades (17.10.2026): mai no tornen a entrar, ni que el lot o la
  // repesca les portin un altre cop (vegeu l'ordre `retira`).
  const retirades = await llegeixRetirades(stateDir);
  const incoming = validateNews(parsePayload(inputText, 'news')).filter(story => {
    if (!esRetirada(story, retirades)) return true;
    process.stdout.write(`AVÍS: «${story.title}» (${story.slug}) és una notícia retirada; no es publica.\n`);
    return false;
  });
  const statePath = join(stateDir, 'news-state.json');
  const previousState = await readJson(statePath, { editionDate: date, items: [], batches: 0 });
  const previous = previousState.editionDate === date && Array.isArray(previousState.items) && previousState.items.length
    ? validateNews(previousState.items).filter(story => !esRetirada(story, retirades))
    : [];
  // Encaminament de seccions: les notícies marcades amb seccio "radar" van
  // NOMÉS a "La IA que passa aquí" (via deriveRadar més avall) i no entren al
  // feed "El senyal d'avui" ni a l'acumulació del dia. La resta segueix el flux
  // habitual; els traiem el camp intern perquè no arribi al contracte públic.
  // El radar es deriva ABANS d'esborrar el camp intern: si no, les peces
  // marcades "catalunya" ja l'haurien perdut quan s'avaluen.
  const radarIncoming = deriveRadar(incoming, date);
  // 15.10.2026: les peces radar-only no surten al feed ni a l'hemeroteca, però
  // necessiten pàgina pròpia (article.php?slug=...). Es guarden senceres a
  // data/radar-arxiu.json; només les que han entrat de debò al radar.
  const radarSlugs = new Set(radarIncoming.map(signal => signal._slug));
  const radarOnlyStories = incoming
    .filter(story => story.seccio === 'radar' && radarSlugs.has(story.slug))
    .map(({ seccio, ...story }) => ({ ...story, editionDate: date }));
  let feedIncoming = incoming.filter(story => story.seccio !== 'radar');
  for (const story of feedIncoming) delete story.seccio;
  // 24.11.2026: el lot de les 06.05 en va portar 6 de feed (+1 de radar) i
  // la portada en va publicar 6. Amb --max-feed (el workflow hi passa 5) cada
  // lot publica com a màxim N notícies de feed. Les que sobren NO es perden:
  // van a .content-state/reserva-feed.json i el lot següent les publica primer,
  // dins de les seves N places (decisió d'en Rafael: «que es publiqui a l'hora
  // de l'edició següent»). La reserva val per al lot següent, encara que sigui
  // l'endemà (el de les 18.05 passa al de les 06.05), però no més enllà d'un dia.
  // El radar ja s'ha derivat abans, així que una peça catalana reservada hi
  // entra igualment ara.
  const reservaPath = join(stateDir, 'reserva-feed.json');
  let reservaAbans = [];
  let overflow = [];
  if (options['max-feed'] !== undefined) {
    const maxFeed = Number(options['max-feed']);
    if (!Number.isInteger(maxFeed) || maxFeed < 1 || maxFeed > 20) throw new Error('--max-feed ha de ser entre 1 i 20.');
    const reservaState = await readJson(reservaPath, { editionDate: date, items: [] });
    const diesReserva = reservaState?.editionDate
      ? (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${reservaState.editionDate}T00:00:00Z`)) / 86400000
      : NaN;
    if (Array.isArray(reservaState?.items) && reservaState.items.length) {
      if (diesReserva === 0 || diesReserva === 1) {
        reservaAbans = validateNews(reservaState.items).filter(story => !esRetirada(story, retirades));
      } else {
        for (const story of reservaState.items) {
          process.stdout.write(`AVÍS: «${story.title}» (${story.slug}) era a la reserva des del ${reservaState.editionDate}; massa antiga, no es publica.\n`);
        }
      }
    }
    // Les reservades que ja són a la portada d'avui o que el lot torna a portar
    // (mateix slug o mateixa URL) no ocupen cap plaça més.
    const jaHiSon = new Set([...previous, ...feedIncoming].flatMap(story => [story.slug, story.sourceUrl.toLocaleLowerCase('ca')]));
    const reservaVigent = reservaAbans.filter(story => !jaHiSon.has(story.slug) && !jaHiSon.has(story.sourceUrl.toLocaleLowerCase('ca')));
    const candidates = [...reservaVigent, ...feedIncoming];
    for (const story of reservaVigent) {
      process.stdout.write(`AVÍS: «${story.title}» (${story.slug}) surt ara de la reserva del lot anterior.\n`);
    }
    if (candidates.length > maxFeed) {
      overflow = candidates.slice(maxFeed);
      for (const story of overflow) {
        process.stdout.write(`AVÍS: el lot porta més de ${maxFeed} notícies de feed; «${story.title}» (${story.slug}) passa a la reserva i sortirà al lot següent.\n`);
      }
    }
    feedIncoming = candidates.slice(0, maxFeed);
  }
  // Cap notícia sense imatge (decisió d'en Rafael del 23.10.2026). Les que
  // arriben sense `image` i sense fitxer a public/assets no es publiquen: es
  // retenen a .content-state/sense-imatge.json i es tornen a provar a cada lot
  // del mateix dia (la xarxa de seguretat de sota les enllaça soles si mentrestant
  // s'ha desat <slug>-AAAAMMDD.jpg). Van al final perquè només ocupin lloc lliure.
  const heldPath = join(stateDir, 'sense-imatge.json');
  const heldState = await readJson(heldPath, { editionDate: date, items: [] });
  const heldBefore = heldState?.editionDate === date && Array.isArray(heldState.items) && heldState.items.length
    ? validateNews(heldState.items).filter(story => !esRetirada(story, retirades))
    : [];
  const items = mergeNews(feedIncoming, [...previous, ...heldBefore], target);

  // Xarxa de seguretat d'imatges: si una notícia no porta el camp `image` però el
  // fitxer generat ja existeix a public/assets/<slug>-AAAAMMDD.(jpg|webp|png),
  // enllaça'l automàticament. Purament additiu: mai treu ni sobreescriu una imatge.
  const compactDate = date.replace(/-/g, '');
  for (const item of items) {
    if (item.image) continue;
    for (const ext of ['jpg', 'webp', 'png']) {
      const candidate = join(publicDir, 'assets', `${item.slug}-${compactDate}.${ext}`);
      if (await exists(candidate)) {
        item.image = `./assets/${item.slug}-${compactDate}.${ext}`;
        break;
      }
    }
  }
  // La mateixa xarxa per a les miniatures del radar (inclou les peces radar-only).
  for (const signal of radarIncoming) {
    if (!signal.image && signal._slug) {
      for (const ext of ['jpg', 'webp', 'png']) {
        const candidate = join(publicDir, 'assets', `${signal._slug}-${compactDate}.${ext}`);
        if (await exists(candidate)) {
          signal.image = `./assets/${signal._slug}-${compactDate}.${ext}`;
          break;
        }
      }
    }
    delete signal._slug;
  }

  const held = [];
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (items[index].image) continue;
    held.unshift(items[index]);
    items.splice(index, 1);
  }
  for (const story of held) {
    process.stdout.write(`AVÍS: «${story.title}» (${story.slug}) no té imatge; es reté i no es publica fins que en tingui (public/assets/${story.slug}-${compactDate}.jpg).\n`);
  }
  if (held.length || heldBefore.length) {
    await atomicWrite(heldPath, `${JSON.stringify({ editionDate: date, items: held }, null, 2)}\n`);
  }
  if (options['max-feed'] !== undefined && (overflow.length || await exists(reservaPath))) {
    // Si la imatge no anava al camp `image`, l'enllacem ara: l'endemà la xarxa
    // de seguretat buscaria el fitxer amb la data nova i no el trobaria.
    for (const story of overflow) {
      if (story.image) continue;
      for (const ext of ['jpg', 'webp', 'png']) {
        const candidate = join(publicDir, 'assets', `${story.slug}-${compactDate}.${ext}`);
        if (await exists(candidate)) {
          story.image = `./assets/${story.slug}-${compactDate}.${ext}`;
          break;
        }
      }
    }
    await atomicWrite(reservaPath, `${JSON.stringify({ editionDate: date, items: overflow }, null, 2)}\n`);
  }

  const now = new Date().toISOString();
  const state = {
    editionDate: date,
    updatedAt: now,
    batches: previousState.editionDate === date ? Number(previousState.batches || 0) + 1 : 1,
    target,
    items
  };

  // Hemeroteca: si el dia ha canviat, l'edició anterior queda arxivada abans de res.
  await archivePreviousEdition(publicDir, previousState, date);

  const newsPath = join(publicDir, 'news.js');
  await backupFile(newsPath, join(stateDir, 'backups'), date);
  await atomicWrite(statePath, `${JSON.stringify(state, null, 2)}\n`);
  await atomicWrite(newsPath, serializeAssignment(ASSIGNMENTS.news.variable, items));

  // Radar català: senyals nous només de notícies catalanes + senyals anteriors, fins a 8.
  const radarPath = join(publicDir, 'radar.js');
  const existingRadar = await readAssignment(radarPath);
  const radar = mergeRadar(radarIncoming, Array.isArray(existingRadar) ? existingRadar : []);
  // 11.10.2026: les entrades de radar anteriors a aquest canvi no portaven imatge.
  // Es completen amb la de la mateixa notícia (per URL de la font o per títol)
  // a l'edició d'avui o a l'hemeroteca, només si el fitxer existeix. Purament
  // additiu: mai treu ni canvia una imatge que ja hi sigui.
  if (radar.some(signal => !signal.image)) {
    const archiveForImages = await readJson(join(stateDir, 'archive.json'), { items: [] });
    const known = [...items, ...(Array.isArray(archiveForImages.items) ? archiveForImages.items : [])].filter(story => story?.image);
    for (const signal of radar) {
      if (signal.image) continue;
      const match = known.find(story => (signal.url && story.sourceUrl === signal.url) || story.title === signal.title);
      if (!match) continue;
      const local = /^\.?\//.test(match.image) ? join(publicDir, match.image.replace(/^\.?\//, '')) : null;
      if (local && !(await exists(local))) continue;
      signal.image = match.image;
      if (match.imageCredit) { signal.imageCredit = match.imageCredit; signal.imageLicense = match.imageLicense; }
      if (match.imageSourceUrl) signal.imageSourceUrl = match.imageSourceUrl;
    }
  }
  if (radar.length) {
    await backupFile(radarPath, join(stateDir, 'backups'), date);
    await atomicWrite(radarPath, serializeAssignment(ASSIGNMENTS.radar.variable, radar));
  }

  // Contractes existents del web: data/articles.json (article.php) i content/latest.json.
  await atomicWrite(join(publicDir, 'data', 'articles.json'), `${JSON.stringify({ updatedAt: now, items }, null, 2)}\n`);
  await atomicWrite(join(publicDir, 'content', 'latest.json'), `${JSON.stringify({
    updatedAt: now,
    items: items.map(({ category, read, title, excerpt }) => ({ category, read, title, excerpt }))
  }, null, 2)}\n`);

  const archivePath = join(stateDir, 'archive.json');
  const archive = await readJson(archivePath, { items: [] });
  const archivedItems = mergeNews(
    items.map(item => ({ ...item, editionDate: date })),
    Array.isArray(archive.items) ? archive.items : [],
    1000
  );
  await atomicWrite(archivePath, `${JSON.stringify({ updatedAt: now, items: archivedItems }, null, 2)}\n`);
  await atomicWrite(join(publicDir, 'data', 'archive.json'), `${JSON.stringify(archivedItems, null, 2)}\n`);

  // Arxiu de les peces radar-only (15.10.2026): el llegeix article.php com a
  // últim recurs, perquè cada notícia del radar tingui pàgina pròpia.
  if (radarOnlyStories.length) {
    const radarArchivePath = join(publicDir, 'data', 'radar-arxiu.json');
    const previousRadarArchive = await readJson(radarArchivePath, []);
    const radarArchive = mergeNews(radarOnlyStories, Array.isArray(previousRadarArchive) ? previousRadarArchive : [], 1000);
    await atomicWrite(radarArchivePath, `${JSON.stringify(radarArchive, null, 2)}\n`);
  }

  const newsletter = {
    editionDate: date,
    generatedAt: now,
    subject: `La setmana d’IA: ${items[0]?.title || 'les històries essencials'}`,
    lead: items[0] || null,
    stories: items.slice(0, 5)
  };
  await atomicWrite(join(publicDir, 'data', 'newsletter.json'), `${JSON.stringify(newsletter, null, 2)}\n`);

  const status = {
    ok: true,
    editionDate: date,
    generatedAt: now,
    target,
    newsCount: items.length,
    batchCount: state.batches,
    radarCount: radar.length || (Array.isArray(existingRadar) ? existingRadar.length : 0),
    newsletterCount: newsletter.stories.length
  };
  await atomicWrite(join(publicDir, 'content-status.json'), `${JSON.stringify(status, null, 2)}\n`);
  process.stdout.write(`${items.length}/${target} notícies publicades; lot ${state.batches} del dia ${date}.\n`);
}

async function ingestEditorial(options) {
  const type = options.type;
  if (!['analysis', 'reflection'].includes(type)) throw new Error('--type ha de ser analysis o reflection.');
  if (!options.input) throw new Error('Falta --input.');
  const publicDir = resolve(options['public-dir'] || '.');
  const stateDir = resolve(options['state-dir'] || '.content-state');
  const payload = validateEditorial(type, parsePayload(await readFile(resolve(options.input), 'utf8'), type));
  // Data de creació garantida (DD.MM.AAAA): si la peça no la porta, es posa la del dia.
  if (!normalizeText(payload.date)) payload.date = displayDate(editionDate());
  // Il·lustració opcional de l'anàlisi: si se'n declara una, ha d'existir de
  // debò. Val el mateix criteri que a la fotografia del dia: més val fallar
  // aquí que publicar una peça amb una imatge trencada.
  if (type === 'analysis' && normalizeText(payload.image) && !payload.image.startsWith('http')) {
    const localImage = join(publicDir, payload.image.replace(/^\.\//, '').replace(/^\//, ''));
    if (!(await exists(localImage))) throw new Error(`analysis: no existeix l’arxiu ${payload.image}.`);
  }
  const output = join(publicDir, ASSIGNMENTS[type].file);
  await backupFile(output, join(stateDir, 'backups'), editionDate());
  // L'anàlisi i el quadern vigents passen a l'arxiu ABANS de ser substituïts.
  const archiveSize = await arxivaPeca(publicDir, payload, type);
  await atomicWrite(output, serializeAssignment(ASSIGNMENTS[type].variable, payload));
  process.stdout.write(`${type} validat i publicat${archiveSize === null ? '' : `; ${archiveSize} a l'arxiu`}.\n`);
}

// Rotació de l'anàlisi (analysis-arxiu.js) i del Quadern IA (quadern-arxiu.js).
// La clau és data+títol i no només la data: una peça corregida el mateix dia (o
// un «Run workflow» a mà, que reingereix sempre) no ha de duplicar-se ni quedar
// alhora vigent i arxivada.
async function arxivaPeca(publicDir, payload, type) {
  const arxiu = type === 'analysis' ? ASSIGNMENTS.analysisArchive : ASSIGNMENTS.reflectionArchive;
  const maxim = type === 'analysis' ? ANALISI_ARXIU_MAX : QUADERN_ARXIU_MAX;
  const clau = item => `${normalizeText(item?.date)}|${normalizeText(item?.title)}`;
  const current = await readAssignment(join(publicDir, ASSIGNMENTS[type].file), '{', '}', null);
  const stored = await readAssignment(join(publicDir, arxiu.file), '[', ']', []);
  let archive = (Array.isArray(stored) ? stored : []).filter(item => item && normalizeText(item.title));
  archive = archive.filter(item => clau(item) !== clau(payload));
  if (current && normalizeText(current.title) && clau(current) !== clau(payload)) {
    archive = [current, ...archive.filter(item => clau(item) !== clau(current))];
  }
  archive = archive.slice(0, maxim);
  await atomicWrite(join(publicDir, arxiu.file), serializeAssignment(arxiu.variable, archive));
  return archive.length;
}

async function ingestDailyImage(options) {
  if (!options.input) throw new Error('Falta --input.');
  const publicDir = resolve(options['public-dir'] || '.');
  const stateDir = resolve(options['state-dir'] || '.content-state');
  const payload = validateDailyImage(parsePayload(await readFile(resolve(options.input), 'utf8'), 'daily-image'));
  if (!payload.image.startsWith('http')) {
    const localImage = join(publicDir, payload.image.replace(/^\.\//, '').replace(/^\//, ''));
    if (!(await exists(localImage))) throw new Error(`daily-image: no existeix l’arxiu ${payload.image}.`);
  }
  const output = join(publicDir, ASSIGNMENTS.dailyImage.file);
  const anteriors = await readJson(join(stateDir, IMATGES_HISTORIAL_FILE), { items: [] });
  const gastades = paraulesGastades(
    (Array.isArray(anteriors.items) ? anteriors.items : []).filter(item => item?.date && item.date !== payload.date),
    payload.date, IMATGES_VETO_PARAULES_DIES
  );
  const repetides = [...new Set([...arrelsClau(payload.escenari), ...arrelsClau(payload.subjecte)])]
    .filter(arrel => gastades.has(arrel))
    .map(arrel => `«${gastades.get(arrel).forma}» (${gastades.get(arrel).dates.join(', ')})`);
  if (repetides.length) {
    process.stderr.write(`daily-image: AVÍS — repeteix ofici o lloc dels últims ${IMATGES_VETO_PARAULES_DIES} dies: ${repetides.join('; ')}.\n`);
  }
  await backupFile(output, join(stateDir, 'backups'), payload.date);
  await atomicWrite(output, serializeAssignment(ASSIGNMENTS.dailyImage.variable, payload));
  await apuntaImatge(stateDir, payload);
  process.stdout.write(`Fotografia editorial del ${payload.date} validada i publicada.\n`);
}

// Apunta la peça a l'historial. Tornar-hi el mateix dia (correcció, segona
// passada) substitueix l'entrada en comptes de duplicar-la.
async function apuntaImatge(stateDir, payload) {
  const path = join(stateDir, IMATGES_HISTORIAL_FILE);
  const historial = await readJson(path, { items: [] });
  const items = (Array.isArray(historial.items) ? historial.items : [])
    .filter(item => item?.date && item.date !== payload.date);
  items.push({
    date: payload.date,
    tema: payload.tema || '',
    escenari: payload.escenari || '',
    subjecte: payload.subjecte || '',
    title: payload.title,
    alt: payload.alt
  });
  items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  await atomicWrite(path, `${JSON.stringify({
    updatedAt: new Date().toISOString(),
    items: items.slice(0, IMATGES_HISTORIAL_MAX)
  }, null, 2)}\n`);
}

// `imatges-recents`: el que la sessió editorial ha de llegir ABANS de generar la
// fotografia del dia. Diu què s'ha publicat, quins temes estan vetats avui i
// quins escenaris i subjectes no es poden repetir.
async function imatgesRecents(options) {
  const stateDir = resolve(options['state-dir'] || '.content-state');
  const avui = normalizeText(options.date) || editionDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(avui)) throw new Error('--date ha de tenir el format AAAA-MM-DD.');
  const finestra = Number(options.dies || IMATGES_LLISTA_DIES);
  if (!Number.isInteger(finestra) || finestra < 1 || finestra > IMATGES_HISTORIAL_MAX) {
    throw new Error(`--dies ha de ser entre 1 i ${IMATGES_HISTORIAL_MAX}.`);
  }

  const historial = await readJson(join(stateDir, IMATGES_HISTORIAL_FILE), { items: [] });
  // Els vetos es calculen SEMPRE sobre l'historial sencer amb la seva pròpia
  // finestra. `--dies` només decideix quantes peces es llisten: si també retallés
  // els vetos, un `--dies 3` desbloquejaria per art de màgia el que està vetat.
  const tots = (Array.isArray(historial.items) ? historial.items : [])
    .filter(item => item?.date && diesEnrere(avui, item.date) >= 0);
  const items = tots.filter(item => diesEnrere(avui, item.date) <= finestra);

  const recull = (camp, dies) => [...new Set(
    tots.filter(item => diesEnrere(avui, item.date) <= dies).map(item => claveu(item[camp])).filter(Boolean)
  )].sort();
  const temesVetats = recull('tema', IMATGES_VETO_TEMA_DIES);
  const temesLliures = TEMES_IMATGE.filter(tema => !temesVetats.includes(tema));
  const gastades = paraulesGastades(tots, avui, IMATGES_VETO_PARAULES_DIES);
  const paraulesVetades = [...gastades.values()].map(entrada => entrada.forma).sort();
  // Què s'ha fet ja dins de cada tema lliure (les 4 últimes), perquè el tema
  // «camp-i-mar» no acabi sempre en pescadors.
  const jaFetPerTema = Object.fromEntries(temesLliures.map(tema => [tema,
    tots.filter(item => claveu(item.tema) === tema).slice(0, 4)
      .map(item => `${item.date}: ${item.escenari} · ${item.subjecte}`)]));

  if (options.json) {
    process.stdout.write(`${JSON.stringify({
      date: avui, finestra, items, temesVetats, temesLliures, paraulesVetades, jaFetPerTema,
      escenarisVetats: recull('escenari', IMATGES_VETO_ESCENA_DIES),
      subjectesVetats: recull('subjecte', IMATGES_VETO_SUBJECTE_DIES)
    }, null, 2)}\n`);
    return;
  }

  const linies = [`Fotografies del dia publicades (últims ${finestra} dies, ${items.length} peces):`];
  if (!items.length) linies.push('  — cap —');
  for (const item of items) {
    const eixos = [item.tema, item.escenari, item.subjecte].filter(Boolean).join(' · ') || 'sense eixos apuntats';
    linies.push(`  ${item.date} · ${eixos} · «${item.title}»`);
    if (item.alt) linies.push(`      ${item.alt}`);
  }
  linies.push('');
  linies.push(`TEMES VETATS avui (publicats en els últims ${IMATGES_VETO_TEMA_DIES} dies): ${temesVetats.join(', ') || 'cap'}`);
  linies.push(`TEMES LLIURES (tria'n un d'aquests): ${temesLliures.join(', ')}`);
  linies.push(`ESCENARIS que no es poden repetir (${IMATGES_VETO_ESCENA_DIES} dies): ${recull('escenari', IMATGES_VETO_ESCENA_DIES).join(', ') || 'cap'}`);
  linies.push(`SUBJECTES que no es poden repetir (${IMATGES_VETO_SUBJECTE_DIES} dies): ${recull('subjecte', IMATGES_VETO_SUBJECTE_DIES).join(', ') || 'cap'}`);
  linies.push('');
  linies.push(`OFICIS I LLOCS GASTATS (${IMATGES_VETO_PARAULES_DIES} dies; cap d'aquestes paraules, ni cap forma o sinònim seu, no pot tornar a sortir a l'escenari ni al subjecte, tampoc com a persona secundària):`);
  linies.push(`  ${paraulesVetades.join(', ') || 'cap'}`);
  linies.push('');
  linies.push('JA FET DINS DE CADA TEMA LLIURE (tria una altra cara del tema, no una variant d\'aquestes):');
  for (const tema of temesLliures) {
    linies.push(`  ${tema}: ${jaFetPerTema[tema].join(' | ') || '—'}`);
  }
  process.stdout.write(`${linies.join('\n')}\n`);
}

// Publica «La reflexió del dia» i fa rodar l'arxiu: la peça vigent, si és d'un
// altre dia, passa al davant de reflexions-arxiu.js. Tornar a executar-ho el
// mateix dia (correcció, segona passada) substitueix la peça sense duplicar res.
async function ingestDailyReflection(options) {
  if (!options.input) throw new Error('Falta --input.');
  const publicDir = resolve(options['public-dir'] || '.');
  const stateDir = resolve(options['state-dir'] || '.content-state');
  const payload = validateDailyReflection(
    parsePayload(await readFile(resolve(options.input), 'utf8'), 'daily-reflection')
  );
  if (payload.body.length < 5 || payload.body.length > 6) {
    process.stdout.write(`AVÍS: la reflexió del dia té ${payload.body.length} paràgrafs (l'encàrrec en demana 5 o 6).\n`);
  }

  const currentPath = join(publicDir, ASSIGNMENTS.dailyReflection.file);
  const archivePath = join(publicDir, ASSIGNMENTS.dailyReflectionArchive.file);
  const current = await readAssignment(currentPath, '{', '}', null);
  const stored = await readAssignment(archivePath, '[', ']', []);
  let archive = Array.isArray(stored) ? stored.filter(item => item && item.date) : [];
  if (current && current.date && current.date !== payload.date) {
    archive = [current, ...archive.filter(item => item.date !== current.date)];
  }
  // La peça del dia mai no ha de ser alhora la vigent i la primera de l'arxiu.
  archive = archive.filter(item => item.date !== payload.date).slice(0, REFLEXIO_ARXIU_MAX);

  await backupFile(currentPath, join(stateDir, 'backups'), payload.date);
  await atomicWrite(currentPath, serializeAssignment(ASSIGNMENTS.dailyReflection.variable, payload));
  await atomicWrite(archivePath, serializeAssignment(ASSIGNMENTS.dailyReflectionArchive.variable, archive));
  process.stdout.write(`Reflexió del dia ${payload.date} publicada (${payload.body.length} paràgrafs, ${payload.words} paraules); ${archive.length} a l'arxiu.\n`);
}

// ———————————————————————————————————————————————————————————————————————————
// «pending»: queda res a incoming/ que no s'hagi arribat a publicar?
//
// Existeix per a la repesca programada dels crons de `content-hub.yml` i
// `reflexio-del-dia.yml` (afegits el 07.08.2026 arran de l'incident del lot
// 18.05, que va quedar orfe 11 hores perquè el seu push va morir dins d'una
// avaria de GitHub Actions i el trigger no es torna a disparar mai).
//
// ⚠️ Per què cal aquesta comprovació i no n'hi ha prou de tornar a ingerir:
// `ingest-news` NO és idempotent. Encara que no hi hagi cap notícia nova,
// cada passada incrementa `batches`, reescriu tots els segells de temps
// (`updatedAt`, `generatedAt`) i deixa una còpia nova a `.content-state/backups/`.
// Un cron cada 30 minuts sense guarda generaria ~48 commits i desplegaments
// inútils al dia, i el `batchCount` diria 48 lots en lloc de 4.
//
// Escriu «yes» o «no» a stdout, el motiu a stderr, i `pending=yes|no` a
// $GITHUB_OUTPUT si la variable hi és. Sempre acaba amb codi 0: que no hi hagi
// feina no és cap error. Si el fitxer d'entrada és corrupte, en canvi, sí que
// falla (codi 1) — val més que el cron es queixi que no pas que calli.
async function pendingWork(options) {
  const what = options.what;
  if (!['news', 'daily-reflection'].includes(what)) {
    throw new Error('--what ha de ser news o daily-reflection.');
  }
  if (!options.input) throw new Error('Falta --input.');
  const publicDir = resolve(options['public-dir'] || '.');
  const stateDir = resolve(options['state-dir'] || '.content-state');
  const inputPath = resolve(options.input);

  let pending = false;
  let reason;

  if (!(await exists(inputPath))) {
    reason = `no hi ha cap ${basename(inputPath)}`;
  } else if (what === 'news') {
    const incoming = validateNews(parsePayload(await readFile(inputPath, 'utf8'), 'news'));
    // Les notícies marcades com a "radar" no entren ni al feed ni a l'arxiu,
    // de manera que no hi ha cap rastre fiable per saber si ja s'han ingerit.
    // Un lot que només en porti no dispara la repesca: val més no fer res que
    // reingerir en bucle. El camí normal (push a incoming/) sí que el cobreix.
    const retirades = await llegeixRetirades(stateDir);
    const slugs = incoming
      .filter(story => story.seccio !== 'radar' && !esRetirada(story, retirades))
      .map(story => story.slug);
    if (!slugs.length) {
      reason = 'el lot només porta senyals de radar; la repesca no hi arriba';
    } else {
      const archive = await readJson(join(stateDir, 'archive.json'), { items: [] });
      const publicat = new Set((Array.isArray(archive.items) ? archive.items : []).map(item => item?.slug));
      const falten = slugs.filter(slug => !publicat.has(slug));
      pending = falten.length > 0;
      reason = pending
        ? `${falten.length} de ${slugs.length} notícies sense publicar: ${falten.join(', ')}`
        : `les ${slugs.length} notícies del lot ja són publicades`;
    }
  } else {
    const payload = validateDailyReflection(parsePayload(await readFile(inputPath, 'utf8'), 'daily-reflection'));
    const vigent = await readAssignment(join(publicDir, ASSIGNMENTS.dailyReflection.file), '{', '}', null);
    pending = !vigent?.date || vigent.date !== payload.date;
    reason = pending
      ? `la reflexió pendent és del ${payload.date} i la publicada ${vigent?.date ? `és del ${vigent.date}` : 'no existeix'}`
      : `la reflexió del ${payload.date} ja és publicada`;
  }

  process.stdout.write(`${pending ? 'yes' : 'no'}\n`);
  process.stderr.write(`Feina pendent (${what}): ${pending ? 'SÍ' : 'no'} — ${reason}.\n`);
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, `pending=${pending ? 'yes' : 'no'}\n`);
  }
}

// ---------------------------------------------------------------------------
// Retirar una notícia publicada (17.10.2026).
// Fins ara no hi havia cap manera de treure una notícia equivocada: news.js i
// la resta es regeneren i no es poden editar a mà, i si només es treia de
// l'estat la repesca (`pending`) la tornava a publicar des d'incoming/. Aquesta
// ordre la treu de tots els fitxers generats i l'apunta a
// .content-state/retirades.json, que `ingest-news` i `pending` respecten.
// ---------------------------------------------------------------------------
async function llegeixRetirades(stateDir) {
  const data = await readJson(join(stateDir, 'retirades.json'), { items: [] });
  return Array.isArray(data?.items) ? data.items : [];
}

function esRetirada(story, retirades) {
  if (!story || !retirades.length) return false;
  const url = normalizeText(story.sourceUrl || story.url).toLocaleLowerCase('ca');
  return retirades.some(entry => (entry.slug && entry.slug === (story.slug || story._slug))
    || (entry.sourceUrl && url && entry.sourceUrl.toLocaleLowerCase('ca') === url)
    || (entry.title && normalizeText(story.title) === entry.title));
}

async function retiraNoticia(options) {
  const slug = normalizeText(options.slug);
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error('Falta --slug (només a-z, 0-9 i guions).');
  const publicDir = resolve(options['public-dir'] || '.');
  const stateDir = resolve(options['state-dir'] || '.content-state');
  const motiu = normalizeText(options.motiu);
  const date = editionDate();

  // Busquem la notícia a l'estat o a l'hemeroteca per saber-ne el títol i la font.
  const statePath = join(stateDir, 'news-state.json');
  const state = await readJson(statePath, null);
  const archivePath = join(stateDir, 'archive.json');
  const archive = await readJson(archivePath, { items: [] });
  const archiveItems = Array.isArray(archive.items) ? archive.items : [];
  const trobada = (Array.isArray(state?.items) ? state.items : []).find(item => item.slug === slug)
    || archiveItems.find(item => item.slug === slug);
  if (!trobada) throw new Error(`No hi ha cap notícia publicada amb l'slug ${slug}.`);
  const entrada = {
    slug,
    title: normalizeText(trobada.title),
    sourceUrl: normalizeText(trobada.sourceUrl),
    retiradaEl: date,
    ...(motiu ? { motiu } : {})
  };
  const retirades = (await llegeixRetirades(stateDir)).filter(item => item.slug !== slug);
  retirades.unshift(entrada);
  await atomicWrite(join(stateDir, 'retirades.json'), `${JSON.stringify({ items: retirades }, null, 2)}\n`);
  const fora = story => !esRetirada(story, [entrada]);
  const now = new Date().toISOString();
  const tocats = [];

  // Edició del dia: estat, news.js, articles.json, latest.json, butlletí i estat públic.
  if (state && Array.isArray(state.items)) {
    const items = state.items.filter(fora);
    if (items.length !== state.items.length) {
      await backupFile(join(publicDir, 'news.js'), join(stateDir, 'backups'), date);
      await atomicWrite(statePath, `${JSON.stringify({ ...state, updatedAt: now, items }, null, 2)}\n`);
      await atomicWrite(join(publicDir, 'news.js'), serializeAssignment(ASSIGNMENTS.news.variable, items));
      await atomicWrite(join(publicDir, 'data', 'articles.json'), `${JSON.stringify({ updatedAt: now, items }, null, 2)}\n`);
      await atomicWrite(join(publicDir, 'content', 'latest.json'), `${JSON.stringify({
        updatedAt: now,
        items: items.map(({ category, read, title, excerpt }) => ({ category, read, title, excerpt }))
      }, null, 2)}\n`);
      const newsletterPath = join(publicDir, 'data', 'newsletter.json');
      const newsletter = await readJson(newsletterPath, null);
      if (newsletter && newsletter.editionDate === state.editionDate) {
        await atomicWrite(newsletterPath, `${JSON.stringify({
          ...newsletter,
          subject: `La setmana d’IA: ${items[0]?.title || 'les històries essencials'}`,
          lead: items[0] || null,
          stories: items.slice(0, 5)
        }, null, 2)}\n`);
      }
      const statusPath = join(publicDir, 'content-status.json');
      const status = await readJson(statusPath, null);
      if (status) await atomicWrite(statusPath, `${JSON.stringify({ ...status, newsCount: items.length }, null, 2)}\n`);
      tocats.push('news.js', 'data/articles.json', 'content/latest.json', 'data/newsletter.json');
    }
  }

  // Radar català.
  const radarPath = join(publicDir, 'radar.js');
  const radar = await readAssignment(radarPath);
  if (Array.isArray(radar)) {
    const net = radar.filter(fora);
    if (net.length !== radar.length) {
      await backupFile(radarPath, join(stateDir, 'backups'), date);
      await atomicWrite(radarPath, serializeAssignment(ASSIGNMENTS.radar.variable, net));
      tocats.push('radar.js');
    }
  }

  // Hemeroteca interna i pública, arxiu per edicions i arxiu del radar.
  const archiveNet = archiveItems.filter(fora);
  if (archiveNet.length !== archiveItems.length) {
    await atomicWrite(archivePath, `${JSON.stringify({ ...archive, updatedAt: now, items: archiveNet }, null, 2)}\n`);
    await atomicWrite(join(publicDir, 'data', 'archive.json'), `${JSON.stringify(archiveNet, null, 2)}\n`);
    tocats.push('data/archive.json');
  }
  const arxiuPath = join(publicDir, 'data', 'arxiu.json');
  const arxiu = await readJson(arxiuPath, null);
  if (arxiu && Array.isArray(arxiu.editions)) {
    let canvis = false;
    for (const edition of arxiu.editions) {
      if (!Array.isArray(edition?.items)) continue;
      const net = edition.items.filter(fora);
      if (net.length !== edition.items.length) { edition.items = net; canvis = true; }
    }
    if (canvis) {
      await atomicWrite(arxiuPath, `${JSON.stringify(arxiu, null, 2)}\n`);
      tocats.push('data/arxiu.json');
    }
  }
  const radarArxiuPath = join(publicDir, 'data', 'radar-arxiu.json');
  const radarArxiu = await readJson(radarArxiuPath, null);
  if (Array.isArray(radarArxiu)) {
    const net = radarArxiu.filter(fora);
    if (net.length !== radarArxiu.length) {
      await atomicWrite(radarArxiuPath, `${JSON.stringify(net, null, 2)}\n`);
      tocats.push('data/radar-arxiu.json');
    }
  }
  process.stdout.write(`Retirada «${entrada.title}» (${slug}). Fitxers: ${tocats.join(', ') || 'cap'}.\n`);
}

// Aplica `corregeix(llista)` a tot el que ja s'ha publicat —edició del dia
// (news-state + news.js + articles.json + latest.json + butlletí), hemeroteca
// interna i pública, arxiu per edicions, arxiu del radar i radar.js— i reescriu
// només els fitxers on `corregeix` torna true. Torna la llista de fitxers tocats.
// L'usen `recategoritza`/`corregeix` i `canvia-imatge` (18.11.2026).
async function reescriuPublicat({ publicDir, stateDir, date, now }, corregeix) {
  const tocats = [];
  // Edició del dia.
  const statePath = join(stateDir, 'news-state.json');
  const state = await readJson(statePath, null);
  if (state && corregeix(state.items)) {
    const items = state.items;
    await backupFile(join(publicDir, 'news.js'), join(stateDir, 'backups'), date);
    await atomicWrite(statePath, `${JSON.stringify({ ...state, updatedAt: now }, null, 2)}\n`);
    await atomicWrite(join(publicDir, 'news.js'), serializeAssignment(ASSIGNMENTS.news.variable, items));
    await atomicWrite(join(publicDir, 'data', 'articles.json'), `${JSON.stringify({ updatedAt: now, items }, null, 2)}\n`);
    await atomicWrite(join(publicDir, 'content', 'latest.json'), `${JSON.stringify({
      updatedAt: now,
      items: items.map(({ category, read, title, excerpt }) => ({ category, read, title, excerpt }))
    }, null, 2)}\n`);
    const newsletterPath = join(publicDir, 'data', 'newsletter.json');
    const newsletter = await readJson(newsletterPath, null);
    if (newsletter && newsletter.editionDate === state.editionDate) {
      await atomicWrite(newsletterPath, `${JSON.stringify({ ...newsletter, lead: items[0] || null, stories: items.slice(0, 5) }, null, 2)}\n`);
      tocats.push('data/newsletter.json');
    }
    tocats.push('news.js', 'data/articles.json', 'content/latest.json');
  }

  // Hemeroteca interna i pública.
  const archivePath = join(stateDir, 'archive.json');
  const archive = await readJson(archivePath, null);
  if (archive && corregeix(archive.items)) {
    await atomicWrite(archivePath, `${JSON.stringify({ ...archive, updatedAt: now }, null, 2)}\n`);
    tocats.push('.content-state/archive.json');
  }
  const publicArchivePath = join(publicDir, 'data', 'archive.json');
  const publicArchive = await readJson(publicArchivePath, null);
  if (Array.isArray(publicArchive) && corregeix(publicArchive)) {
    await atomicWrite(publicArchivePath, `${JSON.stringify(publicArchive, null, 2)}\n`);
    tocats.push('data/archive.json');
  }

  // Arxiu per edicions i arxiu del radar.
  const arxiuPath = join(publicDir, 'data', 'arxiu.json');
  const arxiu = await readJson(arxiuPath, null);
  if (arxiu && Array.isArray(arxiu.editions)) {
    let canviat = false;
    for (const edition of arxiu.editions) canviat = corregeix(edition?.items) || canviat;
    if (canviat) {
      await atomicWrite(arxiuPath, `${JSON.stringify(arxiu, null, 2)}\n`);
      tocats.push('data/arxiu.json');
    }
  }
  const radarArxiuPath = join(publicDir, 'data', 'radar-arxiu.json');
  const radarArxiu = await readJson(radarArxiuPath, null);
  if (Array.isArray(radarArxiu) && corregeix(radarArxiu)) {
    await atomicWrite(radarArxiuPath, `${JSON.stringify(radarArxiu, null, 2)}\n`);
    tocats.push('data/radar-arxiu.json');
  }
  // Radar (26.10.2026): només l'ortografia; la categoria del radar és una altra
  // classificació i corregeix() se la salta (els senyals porten `place`).
  const radarPath = join(publicDir, 'radar.js');
  const radarActual = await readAssignment(radarPath, '[', ']', null);
  if (Array.isArray(radarActual) && corregeix(radarActual)) {
    await backupFile(radarPath, join(stateDir, 'backups'), date);
    await atomicWrite(radarPath, serializeAssignment(ASSIGNMENTS.radar.variable, radarActual));
    tocats.push('radar.js');
  }
  return tocats;
}

// Recategoritza (18.10.2026): aplica categoriaTerritorial a tot el que ja s'ha
// publicat —edició del dia, hemeroteca, arxiu per edicions i arxiu del radar—
// sense esperar cap lot nou. Només canvia el camp `category` de les notícies amb
// categoria territorial; no treu ni afegeix res. Es pot tornar a executar: si no
// hi ha res a canviar, no escriu cap fitxer.
async function recategoritza(options) {
  const publicDir = resolve(options['public-dir'] || '.');
  const stateDir = resolve(options['state-dir'] || '.content-state');
  const date = editionDate();
  const now = new Date().toISOString();
  const canvis = [];
  const ortografies = [];
  const tocats = [];
  const corregeix = list => {
    let canviat = false;
    for (const story of Array.isArray(list) ? list : []) {
      if (!story || typeof story !== 'object') continue;
      // 26.10.2026: la mateixa passada arregla la ç perduda als titulars i cossos
      // ja publicats (edició del dia, hemeroteca, arxius i radar).
      const ortografia = corregeixOrtografiaPeca(story);
      if (ortografia.length) {
        ortografies.push(`ortografia (${[...new Set(ortografia)].join(', ')}): «${story.title}»`);
        canviat = true;
      }
      if (typeof story.category !== 'string' || story.place) continue;
      const nova = categoriaTerritorial(story);
      if (nova !== story.category) {
        canvis.push(`${story.category} → ${nova}: «${story.title}»`);
        story.category = nova;
        canviat = true;
      }
    }
    return canviat;
  };

  tocats.push(...await reescriuPublicat({ publicDir, stateDir, date, now }, corregeix));

  for (const linia of [...new Set([...canvis, ...ortografies])]) process.stdout.write(`${linia}\n`);
  process.stdout.write(`Recategoritzades: ${new Set(canvis).size}. Ortografia: ${new Set(ortografies).size}. Fitxers: ${tocats.join(', ') || 'cap'}.\n`);
}

// Canvia la imatge d'una notícia ja publicada (18.11.2026). En Rafael: «la
// notícia de Fei-Fei Li surt desenfocada i amb la cara tallada; corregeix-ho i
// que no torni a passar». La foto nova la baixa i la retalla el workflow
// refes-fotos.yml (fotos-llicencia.py --refes); aquesta ordre només posa la
// ruta i el crèdit nous a tot arreu on surt la notícia (edició del dia,
// hemeroteca, arxius, butlletí). Sense --credit, treu el crèdit (il·lustració).
async function canviaImatge(options) {
  const slug = String(options.slug || '').trim();
  const imatge = String(options.image || '').trim();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error('canvia-imatge: cal --slug');
  if (!/^\.\/assets\/[a-z0-9._-]+\.(?:jpe?g|webp|png)$/.test(imatge)) throw new Error('canvia-imatge: cal --image ./assets/<fitxer>');
  const publicDir = resolve(options['public-dir'] || '.');
  if (!existsSync(join(publicDir, imatge.slice(2)))) throw new Error(`canvia-imatge: ${imatge} no existeix a ${publicDir}`);
  const stateDir = resolve(options['state-dir'] || '.content-state');
  const credit = String(options.credit || '').trim();
  const llicencia = String(options.llicencia || '').trim();
  const font = String(options.font || '').trim();
  if (credit && !llicencia) throw new Error('canvia-imatge: amb --credit cal --llicencia');
  let trobades = 0;
  const corregeix = list => {
    let canviat = false;
    for (const story of Array.isArray(list) ? list : []) {
      if (!story || typeof story !== 'object' || story.slug !== slug) continue;
      trobades += 1;
      story.image = imatge;
      if (credit) {
        story.imageCredit = credit;
        story.imageLicense = llicencia;
        if (/^https?:\/\//.test(font)) story.imageSourceUrl = font;
        else delete story.imageSourceUrl;
      } else {
        delete story.imageCredit;
        delete story.imageLicense;
        delete story.imageSourceUrl;
      }
      canviat = true;
    }
    return canviat;
  };
  const tocats = await reescriuPublicat({ publicDir, stateDir, date: editionDate(), now: new Date().toISOString() }, corregeix);
  if (!trobades) throw new Error(`canvia-imatge: no he trobat cap notícia publicada amb l'slug ${slug}`);
  process.stdout.write(`Imatge de ${slug} → ${imatge}${credit ? ` (${credit}, ${llicencia})` : ''}. Fitxers: ${tocats.join(', ')}.\n`);
}

// Canvia el titular d'una notícia ja publicada (29.11.2026). En Rafael troba
// confusos alguns titulars i fins ara l'única sortida era retirar la notícia
// sencera. Aquesta ordre posa el titular nou a tot arreu on surt (edició del
// dia, hemeroteca, arxius, radar i butlletí) sense tocar l'slug, la URL ni el
// cos. Opcionalment, --excerpt canvia també l'entradeta.
async function canviaTitol(options) {
  const slug = String(options.slug || '').trim();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error('canvia-titol: cal --slug');
  const titol = normalizeText(options.title);
  if (!titol) throw new Error('canvia-titol: cal --title "<titular nou>"');
  const entradeta = normalizeText(options.excerpt);
  const publicDir = resolve(options['public-dir'] || '.');
  const stateDir = resolve(options['state-dir'] || '.content-state');
  let anterior = '';
  let trobades = 0;
  const corregeix = list => {
    let canviat = false;
    for (const story of Array.isArray(list) ? list : []) {
      if (!story || typeof story !== 'object' || story.slug !== slug) continue;
      trobades += 1;
      if (!anterior) anterior = normalizeText(story.title);
      if (story.title !== titol) { story.title = titol; canviat = true; }
      // Al radar l'entradeta es diu `summary`; a la resta, `excerpt`.
      if (entradeta) {
        const camp = 'summary' in story && !('excerpt' in story) ? 'summary' : 'excerpt';
        if (story[camp] !== entradeta) { story[camp] = entradeta; canviat = true; }
      }
    }
    return canviat;
  };
  const tocats = await reescriuPublicat({ publicDir, stateDir, date: editionDate(), now: new Date().toISOString() }, corregeix);
  if (!trobades) throw new Error(`canvia-titol: no he trobat cap notícia publicada amb l'slug ${slug}`);
  // L'assumpte del butlletí repeteix el titular de la primera notícia.
  const newsletterPath = join(publicDir, 'data', 'newsletter.json');
  const newsletter = await readJson(newsletterPath, null);
  if (anterior && typeof newsletter?.subject === 'string' && newsletter.subject.includes(anterior)) {
    await atomicWrite(newsletterPath, `${JSON.stringify({ ...newsletter, subject: newsletter.subject.replace(anterior, titol) }, null, 2)}\n`);
    if (!tocats.includes('data/newsletter.json')) tocats.push('data/newsletter.json');
  }
  // «La premsa en parla» i els vídeos guarden una còpia del titular
  // (`noticiaTitol`) que els seus recolls no tornen a llegir mai.
  for (const [fitxer, clau] of [['premsa.json', 'articles'], ['videos.json', 'videos']]) {
    const ruta = join(publicDir, 'data', fitxer);
    const dades = await readJson(ruta, null);
    const llista = Array.isArray(dades?.[clau]) ? dades[clau] : null;
    if (!llista) continue;
    let canviat = false;
    for (const peca of llista) {
      if (peca?.noticia === slug && peca.noticiaTitol !== titol.slice(0, 220)) {
        peca.noticiaTitol = titol.slice(0, 220);
        canviat = true;
      }
    }
    if (canviat) {
      await atomicWrite(ruta, `${JSON.stringify(dades, null, 1)}\n`);
      tocats.push(`data/${fitxer}`);
    }
  }
  const paraules = titol.split(/\s+/).filter(Boolean).length;
  if (paraules > TITULAR_MAX_PARAULES) {
    process.stdout.write(`AVÍS: el titular nou també és llarg (${paraules} paraules, màxim ${TITULAR_MAX_PARAULES}).\n`);
  }
  process.stdout.write(`Titular de ${slug}: «${anterior}» → «${titol}». Fitxers: ${tocats.join(', ') || 'cap (ja hi era)'}.\n`);
}

// ── Enquadrament de les il·lustracions (31.10.2026) ─────────────────────────
// En Rafael: «surten moltes fotos amb gent d'esquena; que surtin de cara en un
// 70% de les ocasions, sempre que la notícia no parli de persones famoses».
// 02.11.2026: «massa fotos mirant de cara, deixem-ho en un 50%».
// La sessió editorial no pot comptar bé un percentatge a ull, i cada lot és de 5: per
// això el repartiment és DETERMINISTA. Les notícies que el títol lliga al banc
// de retrats (automation/retrats.json, el mateix criteri que fotos-llicencia.py)
// porten foto real i no compten; de la resta, un 50% surt «de cara».
const ENQUADRAMENT_QUOTA_CARA = 0.5;

function hashFnv(text) {
  let hash = 0x811c9dc5;
  for (const char of String(text)) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function trobaRetrat(titol, persones) {
  let millor = null;
  for (const persona of persones) {
    if ((persona.noSi || []).some(text => titol.includes(text))) continue;
    for (const nom of [persona.nom, ...(persona.alies || [])]) {
      if (!nom) continue;
      const escapat = nom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = new RegExp(`(?<![\\p{L}\\p{N}_·])${escapat}(?![\\p{L}\\p{N}_·])`, 'u').exec(titol);
      if (match && (!millor || match.index < millor.index)) millor = { index: match.index, persona };
    }
  }
  return millor ? millor.persona : null;
}

function enquadramentsLot(items, persones = [], quota = ENQUADRAMENT_QUOTA_CARA) {
  const resultat = items.map(item => {
    const persona = trobaRetrat(String(item?.title || ''), persones);
    return persona
      ? { slug: item.slug, enquadrament: 'retrat', persona: persona.nom }
      : { slug: item.slug, enquadrament: null };
  });
  const elegibles = resultat.filter(item => !item.enquadrament);
  if (elegibles.length) {
    // Quantes «de cara»: 0,5 × n, i la fracció s'arrodoneix amunt o avall segons
    // els slugs del lot, de manera que a la llarga surt exactament el 50%.
    const sorteig = (hashFnv(elegibles.map(item => item.slug).join('|')) % 1000) / 1000;
    const nCara = Math.min(elegibles.length, Math.floor(elegibles.length * quota + sorteig));
    const ordre = [...elegibles].sort((a, b) => hashFnv(a.slug) - hashFnv(b.slug) || String(a.slug).localeCompare(String(b.slug)));
    ordre.forEach((item, index) => { item.enquadrament = index < nCara ? 'de-cara' : 'lliure'; });
  }
  return resultat;
}

async function enquadraments(options) {
  if (!options.input) throw new Error('Falta --input (incoming/news-batch.json).');
  // No es fa servir validateNews: la comanda s'executa ABANS de generar les
  // imatges, i el lot encara no porta `image`.
  const lot = parsePayload(await readFile(resolve(options.input), 'utf8'), 'news');
  const items = (Array.isArray(lot) ? lot : []).filter(item => item && typeof item === 'object' && item.slug);
  if (!items.length) throw new Error('El lot no porta cap notícia amb slug.');
  const banc = await readJson(resolve(options.retrats || 'automation/retrats.json'), { persones: [] });
  const resultat = enquadramentsLot(items, Array.isArray(banc.persones) ? banc.persones : []);

  if (options.json) {
    process.stdout.write(`${JSON.stringify(resultat, null, 2)}\n`);
    return;
  }
  const text = {
    'retrat': persona => `RETRAT (${persona}): foto real automàtica; la il·lustració de recanvi, SENSE cap cara`,
    'de-cara': () => 'DE CARA: si hi surten persones, la principal mira a càmera o de tres quarts, amb la cara ben visible',
    'lliure': () => 'LLIURE: perfil, esquena, mans, grup o sense persones, el que millor expliqui la notícia'
  };
  for (const item of resultat) process.stdout.write(`${item.slug}: ${text[item.enquadrament](item.persona)}\n`);
  const elegibles = resultat.filter(item => item.enquadrament !== 'retrat');
  process.stdout.write(`De cara: ${elegibles.filter(item => item.enquadrament === 'de-cara').length} de ${elegibles.length} il·lustracions (objectiu: 50%).\n`);
}

async function validateCommand(options) {
  if (!options.input || !options.type) throw new Error('Falten --input i --type.');
  const text = await readFile(resolve(options.input), 'utf8');
  const payload = parsePayload(text, options.type);
  if (options.type === 'news') validateNews(payload);
  else if (options.type === 'daily-reflection') validateDailyReflection(payload);
  else validateEditorial(options.type, payload);
  process.stdout.write(`${options.type}: contingut vàlid.\n`);
}

function usage() {
  return `Ús:
  node content-hub.mjs ingest-news --input news.js --public-dir . --state-dir .content-state
  node content-hub.mjs ingest-editorial --type analysis|reflection --input fitxer.json --public-dir .
  node content-hub.mjs ingest-daily-image --input daily-image.json --public-dir .
  node content-hub.mjs ingest-daily-reflection --input daily-reflection.json --public-dir .
  node content-hub.mjs validate --type news|analysis|reflection|daily-reflection --input fitxer.json
  node content-hub.mjs pending --what news|daily-reflection --input fitxer.json --public-dir . --state-dir .content-state
  node content-hub.mjs imatges-recents --state-dir .content-state [--dies 30] [--json]\n  node content-hub.mjs enquadraments --input incoming/news-batch.json [--retrats automation/retrats.json] [--json]\n  node content-hub.mjs retira --slug <slug> [--motiu "…"] --public-dir public --state-dir .content-state\n  node content-hub.mjs recategoritza --public-dir public --state-dir .content-state\n  node content-hub.mjs corregeix --public-dir public --state-dir .content-state   (el mateix: categoria i ortografia)\n  node content-hub.mjs canvia-imatge --slug <slug> --image ./assets/<fitxer> [--credit "…" --llicencia "…" --font <url>] --public-dir public --state-dir .content-state\n  node content-hub.mjs canvia-titol --slug <slug> --title "…" [--excerpt "…"] --public-dir public --state-dir .content-state\n`;
}

try {
  const { command, options } = parseArguments(process.argv.slice(2));
  if (command === 'ingest-news') await ingestNews(options);
  else if (command === 'ingest-editorial') await ingestEditorial(options);
  else if (command === 'ingest-daily-image') await ingestDailyImage(options);
  else if (command === 'ingest-daily-reflection') await ingestDailyReflection(options);
  else if (command === 'validate') await validateCommand(options);
  else if (command === 'pending') await pendingWork(options);
  else if (command === 'imatges-recents') await imatgesRecents(options);
  else if (command === 'enquadraments') await enquadraments(options);
  else if (command === 'retira') await retiraNoticia(options);
  else if (command === 'recategoritza' || command === 'corregeix') await recategoritza(options);
  else if (command === 'canvia-imatge') await canviaImatge(options);
  else if (command === 'canvia-titol') await canviaTitol(options);
  else {
    process.stdout.write(usage());
    process.exitCode = command ? 1 : 0;
  }
} catch (error) {
  process.stderr.write(`Content Hub: ${error.message}\n`);
  process.exitCode = 1;
}
