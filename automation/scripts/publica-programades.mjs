// Publicació programada de les col·laboracions (19.10.2026)
// ========================================================
//
// Per què existeix: fins al 19.10.2026, cada tribuna, veu de CIVICAi o peça
// d'empresa la publicava una sessió de Claude el dia que tocava. Si la tasca no
// es disparava (el Mac d'en Rafael apagat, una sessió sense permís de push…),
// la peça no sortia. Ara la sessió (o la tasca «Cua de publicació») només deixa
// la peça, ja preparada i aprovada per en Rafael, a la cua
// `incoming/peces-programades.json`, i aquest script la publica sol el dia que toca.
//
// Format de la cua:
//
//   [{ "seccio": "veus-de-civicai",           // o "veus-de-civicai-estudi",
//                                              //   "veus-de-l-administracio(-estudi)",
//                                              //   "conversa",
//                                              //   "empresa", "tribuna", "estudi"
//      "publica": "2026-10-21",               // dia de publicació (hora de Madrid)
//      "peca": { …camps de CLAUDE.md… } }]    // "date" el posa l'script
//
// Què fa amb cada entrada que ja toca (publica <= avui, a Madrid):
//   - veus-de-civicai        → al lloc per data de public/tribuna-arxiu.js (cal "serie")
//   - veus-de-civicai-estudi → al lloc per data de public/estudis-arxiu.js (cal "serie")
//   - veus-de-l-administracio        → com veus-de-civicai (cal "serie": "veus-de-l-administracio")
//   - veus-de-l-administracio-estudi → com veus-de-civicai-estudi (ídem)
//   - conversa               → com veus-de-civicai (cal "serie": "converses" i que sigui
//                              una entrevista, "category": "ENTREVISTA")
//   - empresa                → al davant de public/empresa.js
//   - tribuna                → public/tribuna.js; la vigent passa a tribuna-arxiu.js
//   - estudi                 → public/estudis.js; el vigent passa a estudis-arxiu.js
//   i després puja el ?v= (amb lletra) dels fitxers tocats als HTML que els
//   carreguen, VERSIO_MANUAL d'app.js i el ?v= d'app.js a index.html.
//
// Salvaguardes: una peça amb "photo": "" no es publica mai: s'espera a la cua fins
// que s'hi posi el retrat confirmat (decisió d'en Rafael del 19.10.2026).
// Si la foto de la peça encara no és a public/ (p. ex. el workflow
// fotos-drive.yml no l'ha baixada), l'entrada s'espera a la passada següent. Si ja
// hi ha publicada una peça amb el mateix títol, l'entrada es treu de la cua sense
// tornar-la a publicar. Una entrada mal formada queda a la cua amb el camp "error".
// Una entrada amb el text malmès (parèntesis buits, dos espais seguits, cursiva
// sense tancar: revisaText) queda a la cua amb el camp "revisa" i no es publica
// fins que s'arregla; no fa fallar la passada (27.10.2026). Abans de pujar la cua:
//   node automation/scripts/publica-programades.mjs --revisa
//
// Ús: node automation/scripts/publica-programades.mjs [--public public]
//       [--cua incoming/peces-programades.json] [--avui AAAA-MM-DD] [--revisa]
//       [--ignora-hora]   (publica les peces del dia encara que siguin abans de les 6.00)
// Escriu a stdout una línia «PUBLICADA: …» per peça; acaba amb codi 1 si hi ha
// entrades amb error.

import { readFile, writeFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const SECCIONS = {
  'veus-de-civicai': { fitxer: 'tribuna-arxiu.js', variable: 'IA_TRIBUNA_ARXIU', tipus: 'arxiu', serie: 'veus-de-civicai' },
  'veus-de-civicai-estudi': { fitxer: 'estudis-arxiu.js', variable: 'IA_ESTUDIS_ARXIU', tipus: 'arxiu', serie: 'veus-de-civicai' },
  // 22.10.2026 (decisió d'en Rafael): «Veus de l'administració» passa a ser una secció com
  // Veus de CIVICAi: banda pròpia a la portada i les peces ja no ocupen la tribuna ni l'estudi vigents.
  'veus-de-l-administracio': { fitxer: 'tribuna-arxiu.js', variable: 'IA_TRIBUNA_ARXIU', tipus: 'arxiu', serie: 'veus-de-l-administracio' },
  'veus-de-l-administracio-estudi': { fitxer: 'estudis-arxiu.js', variable: 'IA_ESTUDIS_ARXIU', tipus: 'arxiu', serie: 'veus-de-l-administracio' },
  // 22.11.2026 (decisió d'en Rafael): «Converses», les entrevistes als convidats, tenen
  // banda pròpia a la portada (just sota «La tribuna») i cua pròpia, una al dia. Formen
  // part de la tribuna (tribuna-arxiu.js, arxiu de la tribuna, secció temàtica), però no
  // n'ocupen la peça vigent.
  conversa: { fitxer: 'tribuna-arxiu.js', variable: 'IA_TRIBUNA_ARXIU', tipus: 'arxiu', serie: 'converses' },
  empresa: { fitxer: 'empresa.js', variable: 'IA_EMPRESA', tipus: 'arxiu' },
  tribuna: { fitxer: 'tribuna.js', variable: 'IA_TRIBUNA', tipus: 'vigent', arxiu: 'tribuna-arxiu.js', variableArxiu: 'IA_TRIBUNA_ARXIU' },
  estudi: { fitxer: 'estudis.js', variable: 'IA_ESTUDI', tipus: 'vigent', arxiu: 'estudis-arxiu.js', variableArxiu: 'IA_ESTUDIS_ARXIU' }
};

// HTML que carreguen cada fitxer de dades amb ?v= (CLAUDE.md, «La tribuna» i «Veus d'empresa»).
export const HTML_DE = {
  'tribuna.js': ['tribuna.html', 'arxiu-tribuna.html'],
  'tribuna-arxiu.js': ['tribuna.html', 'arxiu-tribuna.html'],
  // 28.12.2026: tribuna.html obre l'estudi quan és ell qui ocupa «La tribuna», i l'arxiu els llista.
  'estudis.js': ['estudi.html', 'arxiu-estudis.html', 'tribuna.html', 'arxiu-tribuna.html'],
  'estudis-arxiu.js': ['estudi.html', 'arxiu-estudis.html', 'arxiu-tribuna.html'],
  'empresa.js': ['empresa.html']
};

// Sèries que tenen secció pròpia a la cua: les seves peces no poden anar a tribuna, estudi ni empresa.
const SERIES_AMB_SECCIO = ['veus-de-civicai', 'veus-de-l-administracio', 'converses'];

const OBLIGATORIS = ['category', 'read', 'author', 'role', 'title', 'excerpt', 'body'];

// Eixos temàtics de les peces signades (20.10.2026). Han de coincidir amb les claus de
// tipus 'eix' de public/data/topics.php (ho comprova scripts/prova-eixos.php). Una clau
// desconeguda no atura la peça: es treu i inc/eixos.php la classifica sola.
export const EIXOS = [
  'poder-i-geopolitica', 'economia-i-treball', 'ciencia-salut-i-robotica',
  'riscos-seguretat-i-drets', 'ment-etica-i-humanisme', 'societat-cultura-i-educacio',
];

export function avuiMadrid(ara = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ara);
}

export function horaMadrid(ara = new Date()) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).format(ara);
}

// 02.12.2026 (decisió d'en Rafael): cap peça del dia surt abans de les 6.00 h de
// Madrid. La peça de Bernabé Robles va sortir a la 01.17 h perquè una execució
// fora d'hora (cron de GitHub disparat quan li va venir de gust) va trobar que ja
// era «avui». Abans de l'HORA_MINIMA, el dia efectiu és ahir: les peces endarrerides
// d'altres dies surten igualment, i les d'avui s'esperen a la passada de després de
// les 6. Una execució manual (--ignora-hora, que el workflow posa amb
// workflow_dispatch) o amb --avui explícit no té aquesta guarda.
export const HORA_MINIMA = 6;

export function diaEfectiu(avui, hora, ignoraHora = false) {
  if (ignoraHora || Number(hora) >= HORA_MINIMA) return avui;
  const d = new Date(`${avui}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function dataPeca(iso) {
  const [a, m, d] = iso.split('-');
  return `${d}.${m}.${a}`;
}

function clauData(dmy) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(dmy || '');
  return m ? `${m[3]}${m[2]}${m[1]}` : '00000000';
}

export function validaEntrada(e) {
  if (!e || typeof e !== 'object') return 'entrada buida o mal formada';
  const s = SECCIONS[e.seccio];
  if (!s) return `secció desconeguda «${e.seccio}» (vàlides: ${Object.keys(SECCIONS).join(', ')})`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.publica || '')) return 'camp "publica" absent o no és AAAA-MM-DD';
  const p = e.peca;
  if (!p || typeof p !== 'object') return 'falta l\'objecte "peca"';
  for (const camp of OBLIGATORIS) if (!p[camp] || typeof p[camp] !== 'string') return `a la peça li falta «${camp}»`;
  if (s.serie === 'veus-de-civicai' && p.serie !== s.serie) return 'una veu de CIVICAi ha de portar "serie": "veus-de-civicai"';
  if (s.serie && p.serie !== s.serie) return `una peça de «${e.seccio}» ha de portar "serie": "${s.serie}"`;
  if (p.serie && SERIES_AMB_SECCIO.includes(p.serie) && s.serie !== p.serie) return `una peça amb "serie": "${p.serie}" no pot anar a «${e.seccio}»`;
  if (s.serie === 'converses' && p.category !== 'ENTREVISTA') return 'una conversa ha de ser una entrevista ("category": "ENTREVISTA")';
  if (p.photo && !/^\.\/assets\/[A-Za-z0-9._-]+$/.test(p.photo)) return 'el camp "photo" ha de ser ./assets/<fitxer> o ""';
  return null;
}

// Revisió del text (27.10.2026). La passada de la cua del 26.10.2026 va programar
// dues entrevistes (Artigues, Navas) amb els termes en cursiva esborrats: quedaven
// «extracció automàtica ()», «estalviar  i respondre»… Només es miren casos
// inequívocs: parèntesis buits, dos espais seguits dins d'una línia i un asterisc
// de cursiva sense parella dins d'un paràgraf (els "**" i les vinyetes "* " no compten).
const CAMPS_TEXT = ['title', 'excerpt', 'quote', 'role', 'body'];
const tros = (t, i) => t.slice(Math.max(0, i - 30), i + 30).replace(/\n/g, ' ');

export function revisaText(p) {
  if (!p || typeof p !== 'object') return [];
  const problemes = [];
  for (const camp of CAMPS_TEXT) {
    const t = p[camp];
    if (typeof t !== 'string' || !t) continue;
    let m = /\(\s*\)/.exec(t);
    if (m) problemes.push(`parèntesis buits a «${camp}»: «…${tros(t, m.index)}…»`);
    m = /\S[ \t]{2,}\S/.exec(t);
    if (m) problemes.push(`dos espais seguits a «${camp}» (hi falta una paraula?): «…${tros(t, m.index)}…»`);
    for (const par of t.split(/\n{2,}/)) {
      const net = par.replace(/^[ \t]*[*-][ \t]+/gm, '').replace(/\*\*/g, '');
      if ((net.match(/\*/g) || []).length % 2) {
        problemes.push(`cursiva sense tancar a «${camp}»: «${par.slice(0, 60).replace(/\n/g, ' ')}…»`);
        break;
      }
    }
  }
  return problemes;
}

/** Llegeix un fitxer de dades: retorna { capcalera, dades } (la capçalera és tot el que hi ha abans de l'assignació). */
export function llegeixDades(text, variable) {
  const re = new RegExp(`^window\\.${variable}\\s*=\\s*`, 'gm');
  const marques = [...text.matchAll(re)];
  if (!marques.length) throw new Error(`no hi ha cap «window.${variable} = …» a la columna 0`);
  const darrera = marques.at(-1);
  const json = text.slice(darrera.index + darrera[0].length).trim().replace(/;\s*$/, '');
  return { capcalera: text.slice(0, darrera.index), dades: JSON.parse(json) };
}

export function escriuDades(capcalera, variable, dades) {
  return `${capcalera}window.${variable} = ${JSON.stringify(dades, null, 2)};\n`;
}

/** Insereix una peça en una llista ordenada per data, de la més recent a la més antiga (al davant de les del mateix dia). */
export function insereixPerData(llista, peca) {
  const clau = clauData(peca.date);
  const i = llista.findIndex((x) => clauData(x.date) <= clau);
  if (i === -1) llista.push(peca); else llista.splice(i, 0, peca);
  return llista;
}

/** Nou ?v= amb lletra final (CLAUDE.md: mai només xifres). */
export function nouSegellHtml(avuiIso, hora, actual = '') {
  const base = `${avuiIso.replaceAll('-', '')}${hora}`;
  for (const lletra of 'pqrstuvwxyz') {
    const v = `${base}${lletra}`;
    if (v !== actual) return v;
  }
  return `${base}z`;
}

/** Nou segell de xifres AAAAMMDDNN, sempre més gran que l'actual. */
export function nouSegellXifres(avuiIso, actual = '') {
  const dia = avuiIso.replaceAll('-', '');
  if (actual.startsWith(dia)) {
    const n = Number(actual.slice(8)) + 1;
    return `${dia}${String(n).padStart(2, '0')}`;
  }
  return `${dia}01`;
}

async function existeix(ruta) {
  try { await access(ruta); return true; } catch { return false; }
}

export async function processa({ arrel, cua, avui, hora, fs = { readFile, writeFile, existeix } }) {
  const textos = new Map();
  const llegeix = async (fitxer) => {
    if (!textos.has(fitxer)) textos.set(fitxer, await fs.readFile(join(arrel, fitxer), 'utf8'));
    return textos.get(fitxer);
  };
  const tocats = new Set();
  const pendents = [];
  const publicades = [];
  const descartades = [];

  const ordenada = [...cua].sort((a, b) => String(a.publica).localeCompare(String(b.publica)));
  for (const e0 of ordenada) {
    // "revisa" es recalcula a cada passada: si el text ja s'ha arreglat, desapareix.
    const { revisa: _vella, ...e } = e0 || {};
    const problema = validaEntrada(e0);
    if (problema) { pendents.push({ ...e, error: problema }); continue; }
    // Text amb buits: la peça es queda a la cua (també les de dies vinents, perquè
    // l'editor ho vegi amb marge) però no fa fallar la passada de les altres.
    const avisos = revisaText(e.peca);
    if (avisos.length) { pendents.push({ ...e, revisa: avisos.join(' · ') }); continue; }
    if (e.publica > avui) { pendents.push(e); continue; }
    const { error, ...net } = e;
    const s = SECCIONS[e.seccio];
    const peca = { date: dataPeca(e.publica), ...net.peca };
    peca.date = dataPeca(e.publica);
    if (peca.eix !== undefined && !EIXOS.includes(peca.eix)) {
      console.log(`::warning::${e.seccio} ${e.publica} (${peca.author}): l'eix «${peca.eix}» no existeix; es treu i la peça es classifica sola.`);
      delete peca.eix;
    }

    // Cap peça sense foto (decisió d'en Rafael del 19.10.2026): s'espera a la cua
    // fins que s'hi posi el retrat confirmat de l'autor.
    if (!peca.photo) {
      pendents.push({ ...net, espera: 'falta la foto de l\'autor: cap peça no es publica sense foto (19.10.2026)' });
      continue;
    }
    if (peca.photo && !(await fs.existeix(join(arrel, peca.photo.replace(/^\.\//, ''))))) {
      pendents.push({ ...net, espera: `la foto ${peca.photo} encara no és a public/` });
      continue;
    }

    // Ja publicada? (mateix títol en qualsevol fitxer de la secció)
    const fitxersSeccio = [s.fitxer, s.arxiu].filter(Boolean);
    let jaHiEs = false;
    for (const f of fitxersSeccio) {
      const variable = f === s.fitxer ? s.variable : s.variableArxiu;
      const { dades } = llegeixDades(await llegeix(f), variable);
      const llista = Array.isArray(dades) ? dades : (dades ? [dades] : []);
      if (llista.some((x) => x && x.title === peca.title)) jaHiEs = true;
    }
    if (jaHiEs) { descartades.push({ seccio: e.seccio, title: peca.title, motiu: 'ja estava publicada' }); continue; }

    if (s.tipus === 'arxiu') {
      const { capcalera, dades } = llegeixDades(await llegeix(s.fitxer), s.variable);
      insereixPerData(dades, peca);
      textos.set(s.fitxer, escriuDades(capcalera, s.variable, dades));
      tocats.add(s.fitxer);
    } else {
      const vigent = llegeixDades(await llegeix(s.fitxer), s.variable);
      if (vigent.dades) {
        const arxiu = llegeixDades(await llegeix(s.arxiu), s.variableArxiu);
        insereixPerData(arxiu.dades, vigent.dades);
        textos.set(s.arxiu, escriuDades(arxiu.capcalera, s.variableArxiu, arxiu.dades));
        tocats.add(s.arxiu);
      }
      textos.set(s.fitxer, escriuDades(vigent.capcalera, s.variable, peca));
      tocats.add(s.fitxer);
    }
    publicades.push({ seccio: e.seccio, date: peca.date, author: peca.author, title: peca.title });
  }

  if (tocats.size) {
    // ?v= dels fitxers tocats als HTML que els carreguen
    const htmls = new Set([...tocats].flatMap((f) => HTML_DE[f] || []));
    for (const h of htmls) {
      let text = await llegeix(h);
      for (const f of tocats) {
        const re = new RegExp(`(src="\\./${f.replace('.', '\\.')}\\?v=)([0-9A-Za-z]+)(")`, 'g');
        text = text.replace(re, (_, a, actual, c) => `${a}${nouSegellHtml(avui, hora, actual)}${c}`);
      }
      textos.set(h, text);
      tocats.add(h);
    }
    // VERSIO_MANUAL d'app.js i ?v= d'app.js a index.html
    let app = await llegeix('app.js');
    app = app.replace(/(const VERSIO_MANUAL = ')(\d+)(';)/, (_, a, actual, c) => `${a}${nouSegellXifres(avui, actual)}${c}`);
    textos.set('app.js', app);
    tocats.add('app.js');
    let index = await llegeix('index.html');
    index = index.replace(/(src="\.\/app\.js\?v=)(\d+)(")/, (_, a, actual, c) => `${a}${nouSegellXifres(avui, actual)}${c}`);
    textos.set('index.html', index);
    tocats.add('index.html');

    for (const f of tocats) await fs.writeFile(join(arrel, f), textos.get(f));
  }

  pendents.sort((a, b) => String(a.publica).localeCompare(String(b.publica)));
  return { publicades, pendents, descartades, tocats: [...tocats] };
}

async function main() {
  const args = process.argv.slice(2);
  const opcio = (nom, defecte) => { const i = args.indexOf(nom); return i !== -1 ? args[i + 1] : defecte; };
  const arrel = opcio('--public', 'public');
  const rutaCua = opcio('--cua', 'incoming/peces-programades.json');
  const hora = horaMadrid();
  const avuiReal = avuiMadrid();
  const avui = args.includes('--avui')
    ? opcio('--avui', avuiReal)
    : diaEfectiu(avuiReal, hora, args.includes('--ignora-hora'));
  if (avui !== avuiReal && !args.includes('--avui')) {
    console.log(`Són les ${hora} h a Madrid: abans de les ${HORA_MINIMA}.00 no surt cap peça del dia ${avuiReal} (només les endarrerides).`);
  }

  let cua = [];
  try { cua = JSON.parse(await readFile(rutaCua, 'utf8')); } catch { cua = []; }

  // --revisa: només comprova el text de totes les entrades, sense publicar ni
  // escriure res. L'editor automàtic ho fa abans de cada commit de la cua.
  if (args.includes('--revisa')) {
    let n = 0;
    for (const e of Array.isArray(cua) ? cua : []) {
      for (const av of revisaText(e && e.peca)) { n++; console.log(`✗ ${e.publica} · ${e.peca.author}: ${av}`); }
    }
    console.log(n ? `${n} problema(es) de text a la cua: arregla'ls abans del commit.` : 'Text de la cua: cap problema.');
    if (n) process.exitCode = 1;
    return;
  }
  if (!Array.isArray(cua) || !cua.length) { console.log('Cua buida: cap peça programada.'); return; }

  const { publicades, pendents, descartades } = await processa({ arrel, cua, avui, hora });
  for (const p of publicades) console.log(`PUBLICADA: ${p.seccio} · ${p.date} · ${p.author} — ${p.title}`);
  for (const d of descartades) console.log(`== Fora de la cua (${d.motiu}): ${d.seccio} — ${d.title}`);
  for (const p of pendents) {
    if (p.error) console.log(`::error::${p.seccio || '?'} ${p.publica || '?'}: ${p.error}`);
    else if (p.revisa) console.log(`::error::${p.seccio} ${p.publica} (${p.peca.author}): NO ES PUBLICARÀ fins que s'arregli el text: ${p.revisa}`);
    else if (p.espera) console.log(`::warning::${p.seccio} ${p.publica} (${p.peca.author}): ${p.espera}; es torna a provar a la passada següent.`);
    else console.log(`.. Programada: ${p.seccio} · ${p.publica} · ${p.peca.author}`);
  }
  await writeFile(rutaCua, JSON.stringify(pendents, null, 2) + '\n');
  if (pendents.some((p) => p.error)) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
