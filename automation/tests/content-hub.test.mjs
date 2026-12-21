import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const script = resolve(import.meta.dirname, '..', 'scripts', 'content-hub.mjs');

function story(number, duplicate = false) {
  const id = duplicate ? 1 : number;
  return {
    category: number % 4 === 0 ? 'CATALUNYA' : 'TECNOLOGIA',
    read: '4 MIN',
    slug: `noticia-de-prova-${id}`,
    title: `Notícia de prova ${id}`,
    excerpt: `Resum verificable de la notícia ${id}.`,
    image: `./assets/noticia-${id}.jpg`,
    sourceName: 'Font de prova',
    sourceUrl: `https://example.com/noticia-${id}`,
    sourceDate: '2026-07-17',
    body: `Cos complet de la notícia de prova ${id}.`
  };
}

function run(args, cwd) {
  return spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
}

function parseAssignment(text) {
  return JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
}

test('acumula quatre lots de cinc fins a vint notícies', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  for (let batch = 0; batch < 4; batch += 1) {
    const input = join(root, `batch-${batch}.json`);
    const items = Array.from({ length: 5 }, (_, index) => story(batch * 5 + index + 1));
    await writeFile(input, JSON.stringify(items), 'utf8');
    const result = run(['ingest-news', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-07-17'], root);
    assert.equal(result.status, 0, result.stderr);
  }
  const published = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  const status = JSON.parse(await readFile(join(root, 'content-status.json'), 'utf8'));
  assert.equal(published.length, 20);
  assert.equal(new Set(published.map(item => item.slug)).size, 20);
  assert.equal(status.batchCount, 4);
  assert.equal(status.newsCount, 20);
});

test('elimina duplicats per slug i URL', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const first = join(root, 'first.json');
  const second = join(root, 'second.json');
  await writeFile(first, JSON.stringify(Array.from({ length: 5 }, (_, index) => story(index + 1))), 'utf8');
  await writeFile(second, JSON.stringify([story(6), story(7), story(8), story(9), story(10, true)]), 'utf8');
  assert.equal(run(['ingest-news', '--input', first, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-07-17'], root).status, 0);
  assert.equal(run(['ingest-news', '--input', second, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-07-17'], root).status, 0);
  const published = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.equal(published.length, 9);
});

test('un lot invàlid no modifica la portada anterior', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const valid = join(root, 'valid.json');
  const invalid = join(root, 'invalid.json');
  await writeFile(valid, JSON.stringify(Array.from({ length: 5 }, (_, index) => story(index + 1))), 'utf8');
  await writeFile(invalid, JSON.stringify([{ title: 'Lot trencat' }]), 'utf8');
  assert.equal(run(['ingest-news', '--input', valid, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-07-17'], root).status, 0);
  const before = await readFile(join(root, 'news.js'), 'utf8');
  const result = run(['ingest-news', '--input', invalid, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-07-17'], root);
  assert.notEqual(result.status, 0);
  assert.equal(await readFile(join(root, 'news.js'), 'utf8'), before);
});

test('en canviar de dia inicia una edició nova', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const first = join(root, 'first.json');
  const second = join(root, 'second.json');
  await writeFile(first, JSON.stringify(Array.from({ length: 5 }, (_, index) => story(index + 1))), 'utf8');
  await writeFile(second, JSON.stringify(Array.from({ length: 5 }, (_, index) => story(index + 6))), 'utf8');
  run(['ingest-news', '--input', first, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-07-17'], root);
  run(['ingest-news', '--input', second, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-07-18'], root);
  const published = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.equal(published.length, 5);
  assert.equal(published[0].slug, 'noticia-de-prova-6');
});

test('el radar només incorpora notícies catalanes i conserva els senyals anteriors', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const { mkdir } = await import('node:fs/promises');
  await mkdir(root, { recursive: true });
  const previousRadar = [{
    place: 'Mataró', category: 'EDUCACIÓ', date: '15.07.2026',
    title: 'Senyal anterior curat', summary: 'Es conserva.',
    detail: 'Detall.', source: 'Font local', url: 'https://example.cat/senyal-anterior'
  }];
  await writeFile(join(root, 'radar.js'), `window.IA_RADAR = ${JSON.stringify(previousRadar, null, 2)};\n`, 'utf8');
  const input = join(root, 'batch.json');
  const catalana = { ...story(1), category: 'CATALUNYA', title: 'Barcelona posa en marxa un projecte d’IA', excerpt: 'La Generalitat hi participa.' };
  const global1 = { ...story(2), category: 'TECNOLOGIA', title: 'OpenAI presenta un model nou', excerpt: 'Anunci global sense vincle local.' };
  await writeFile(input, JSON.stringify([catalana, global1, story(3), story(5), story(7)].map((item, i) => ({ ...item, slug: `radar-prova-${i}`, sourceUrl: `https://example.com/radar-${i}`, category: item.category === 'CATALUNYA' ? 'CATALUNYA' : 'TECNOLOGIA', title: item.title.includes('Barcelona') || item.title.includes('OpenAI') ? item.title : `Notícia global ${i}` }))), 'utf8');
  assert.equal(run(['ingest-news', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-07-17'], root).status, 0);
  const radarText = await readFile(join(root, 'radar.js'), 'utf8');
  const radar = parseAssignment(radarText);
  assert.ok(radar.some(item => item.title === 'Barcelona posa en marxa un projecte d’IA'), 'la notícia catalana entra al radar');
  assert.ok(radar.some(item => item.title === 'Senyal anterior curat'), 'els senyals anteriors es conserven');
  assert.ok(!radar.some(item => item.title === 'OpenAI presenta un model nou'), 'les notícies globals no entren al radar');
});

test('una notícia amb seccio "radar" dels territoris va només al radar, no al feed', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const input = join(root, 'batch.json');
  const radarOnly = {
    ...story(1),
    slug: 'adopcio-empresa-gandia-ia',
    sourceUrl: 'https://example.com/adopcio-gandia',
    category: 'EMPRESA',
    title: 'Una empresa de Gandia desplega IA a producció',
    excerpt: 'Cas d’ús real d’una pime local.',
    seccio: 'radar'
  };
  const general = { ...story(2), slug: 'noticia-general-ia', sourceUrl: 'https://example.com/general' };
  await writeFile(input, JSON.stringify([radarOnly, general, story(3), story(5), story(7)]), 'utf8');
  assert.equal(run(['ingest-news', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-07-23'], root).status, 0);

  const feedText = await readFile(join(root, 'news.js'), 'utf8');
  const feed = parseAssignment(feedText);
  assert.equal(feed.length, 4, 'el feed només conté les 4 notícies no marcades com a radar');
  assert.ok(!feed.some(item => item.slug === 'adopcio-empresa-gandia-ia'), 'la notícia radar-only no surt al feed');
  assert.ok(!/"seccio"/.test(feedText), 'el camp intern seccio no arriba mai al contracte públic IA_NEWS');

  const radar = parseAssignment(await readFile(join(root, 'radar.js'), 'utf8'));
  const entrada = radar.find(item => item.title === 'Una empresa de Gandia desplega IA a producció');
  assert.ok(entrada, 'la notícia radar-only dels territoris entra al radar');
  assert.equal(entrada.place, 'Comunitat Valenciana', 'el lloc és el territori real, no «Catalunya» per defecte');

  const archive = JSON.parse(await readFile(join(root, 'data', 'archive.json'), 'utf8'));
  assert.ok(!archive.some(item => item.slug === 'adopcio-empresa-gandia-ia'), 'la notícia radar-only no s’arxiva a l’hemeroteca del feed');
});

test('les peces radar-only tenen pàgina pròpia: slug al radar i arxiu a data/radar-arxiu.json (15.10.2026)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const radarOnly = {
    ...story(1),
    slug: 'ceei-elx-esmorzars-ia',
    sourceUrl: 'https://example.com/ceei-elx',
    category: 'EMPRESA',
    title: "El CEEI d'Elx organitza esmorzars sobre la IA a l'empresa",
    excerpt: 'Tres trobades amb directius a Elx.',
    seccio: 'radar'
  };
  const feedCatala = { ...story(2), slug: 'barcelona-projecte-ia', sourceUrl: 'https://example.com/bcn', title: 'Barcelona posa en marxa un projecte d’IA', seccio: 'catalunya' };
  const first = join(root, 'first.json');
  await writeFile(first, JSON.stringify([radarOnly, feedCatala, story(3), story(5), story(7)]), 'utf8');
  assert.equal(run(['ingest-news', '--input', first, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-10-15'], root).status, 0);

  const radar = parseAssignment(await readFile(join(root, 'radar.js'), 'utf8'));
  assert.equal(radar.find(item => item.title === radarOnly.title)?.slug, 'ceei-elx-esmorzars-ia', 'la peça radar-only porta el slug al radar');
  assert.equal(radar.find(item => item.title === feedCatala.title)?.slug, 'barcelona-projecte-ia', 'la peça del feed també porta el slug al radar');

  const arxiu = JSON.parse(await readFile(join(root, 'data', 'radar-arxiu.json'), 'utf8'));
  assert.equal(arxiu.length, 1, 'només s’arxiva la peça radar-only');
  assert.equal(arxiu[0].slug, 'ceei-elx-esmorzars-ia');
  assert.equal(arxiu[0].body, radarOnly.body, 'es guarda la notícia sencera');
  assert.equal(arxiu[0].editionDate, '2026-10-15');
  assert.ok(!('seccio' in arxiu[0]), 'el camp intern seccio no arriba a l’arxiu públic');

  // Un segon lot no esborra l'arxiu anterior.
  const second = join(root, 'second.json');
  const altra = { ...radarOnly, slug: 'ubesol-cocentaina', sourceUrl: 'https://example.com/ubesol', title: 'Ubesol obre una fàbrica a Cocentaina' };
  await writeFile(second, JSON.stringify([altra, story(9), story(11), story(13), story(15), story(17)]), 'utf8');
  assert.equal(run(['ingest-news', '--input', second, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-10-15'], root).status, 0);
  const arxiu2 = JSON.parse(await readFile(join(root, 'data', 'radar-arxiu.json'), 'utf8'));
  assert.deepEqual(arxiu2.map(item => item.slug), ['ubesol-cocentaina', 'ceei-elx-esmorzars-ia']);
});

test('el radar català descarta les notícies estatals marcades i accepta les dels territoris (15.10.2026)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const input = join(root, 'batch.json');
  // Cas real del 14.10.2026: marcada "radar" però sense res dels territoris.
  const estatal = { ...story(1), slug: 'bbva-poppy-protocol-agents', sourceUrl: 'https://example.com/bbva-poppy', category: 'EMPRESA',
    title: 'El BBVA s’uneix a Poppy, el protocol de Sierra i Meta', excerpt: 'El banc és el primer d’Europa que s’hi adhereix.',
    body: 'El banc amb seu a Bilbao i Madrid participarà en el disseny del protocol.', seccio: 'radar' };
  // Marcada "catalunya" sense terme al titular però amb la Generalitat al cos: hi ha d'entrar.
  const govern = { ...story(2), slug: 'govern-veto-ia-escoles', sourceUrl: 'https://example.com/govern-veto', category: 'EDUCACIÓ',
    title: 'El Govern vol limitar la IA a l’escola', excerpt: 'La portaveu ho anuncia en roda de premsa.',
    body: 'La mesura afectaria els centres educatius que depenen de la Generalitat.', seccio: 'catalunya' };
  // Sense marca, derivada pel titular: una notícia de Mallorca.
  const mallorca = { ...story(3), slug: 'uib-model-ia-posidonia', sourceUrl: 'https://example.com/uib-posidonia', category: 'CIÈNCIA',
    title: 'La UIB entrena una IA per vigilar la posidònia a Mallorca', excerpt: 'El model detecta la regressió de les praderies.' };
  // Global que esmenta Alfonso Valencia: no és local.
  const global1 = { ...story(5), slug: 'model-proteines-global', sourceUrl: 'https://example.com/proteines', category: 'CIÈNCIA',
    title: 'Un model nou prediu interaccions de proteïnes', excerpt: 'Segons Alfonso Valencia, és un pas endavant.' };
  await writeFile(input, JSON.stringify([estatal, govern, mallorca, global1, story(7), story(9)]), 'utf8');
  const result = run(['ingest-news', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-10-15'], root);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /BBVA/, 'el log avisa de la peça descartada');

  const radar = parseAssignment(await readFile(join(root, 'radar.js'), 'utf8'));
  assert.ok(!radar.some(item => item.title.startsWith('El BBVA')), 'una notícia estatal marcada "radar" no entra al radar');
  assert.ok(radar.some(item => item.title === 'El Govern vol limitar la IA a l’escola'), 'una peça "catalunya" amb la Generalitat al cos sí que hi entra');
  assert.equal(radar.find(item => item.title.startsWith('La UIB')).place, 'Mallorca', 'les notícies balears es deriven amb el seu lloc');
  assert.ok(!radar.some(item => item.title.startsWith('Un model nou')), '«Valencia» com a cognom no fa local una notícia global');

  const feed = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.ok(!feed.some(item => item.slug === 'bbva-poppy-protocol-agents'), 'la peça radar-only descartada tampoc no surt al feed');
});

test('seccio "senyal" explícita deixa al feed, fora del radar, un estudi estatal que diu «Catalunya»', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const input = join(root, 'batch.json');
  const estudi = { ...story(1), slug: 'bbva-madrid-catalunya-exposicio-laboral-ia', sourceUrl: 'https://example.com/bbva-estudi', category: 'EMPRESA',
    title: 'Un estudi del BBVA situa Madrid i Catalunya al capdavant de l’exposició laboral a la IA', excerpt: 'Dades agregades d’abast espanyol.', seccio: 'senyal' };
  await writeFile(input, JSON.stringify([estudi, story(2), story(3), story(5), story(7)]), 'utf8');
  assert.equal(run(['ingest-news', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-10-15'], root).status, 0);
  const feedText = await readFile(join(root, 'news.js'), 'utf8');
  assert.ok(parseAssignment(feedText).some(item => item.slug === estudi.slug), 'l’estudi surt al feed');
  assert.ok(!/"seccio"/.test(feedText), 'el camp intern no arriba al contracte públic');
  const radarText = await readFile(join(root, 'radar.js'), 'utf8').catch(() => '[]');
  assert.ok(!parseAssignment(radarText).some(item => item.title.startsWith('Un estudi del BBVA')), '«senyal» el deixa fora del radar');
});

test('el radar conserva la miniatura de la notícia i l’enllaça si el lot no porta image', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const { mkdir } = await import('node:fs/promises');
  await mkdir(join(root, 'assets'), { recursive: true });
  // Una peça radar-only SENSE camp image però amb el fitxer generat a assets/.
  await writeFile(join(root, 'assets', 'radar-sense-camp-image-20261011.jpg'), 'x', 'utf8');
  const ambImatge = { ...story(1), slug: 'barcelona-amb-imatge', sourceUrl: 'https://example.com/bcn-imatge', title: 'Barcelona estrena un servei d’IA', image: './assets/barcelona-amb-imatge-20261011.jpg' };
  const senseCamp = { ...story(2), slug: 'radar-sense-camp-image', sourceUrl: 'https://example.com/radar-sense', title: 'Una empresa de Girona adopta IA', seccio: 'radar' };
  delete senseCamp.image;
  await writeFile(join(root, 'batch.json'), JSON.stringify([ambImatge, senseCamp, story(3), story(5), story(7), story(9)]), 'utf8');
  const result = run(['ingest-news', '--input', join(root, 'batch.json'), '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-10-11'], root);
  assert.equal(result.status, 0, result.stderr);
  const radarText = await readFile(join(root, 'radar.js'), 'utf8');
  const radar = parseAssignment(radarText);
  assert.equal(radar.find(item => item.title === 'Barcelona estrena un servei d’IA').image, './assets/barcelona-amb-imatge-20261011.jpg', 'la imatge de la notícia passa al radar');
  assert.equal(radar.find(item => item.title === 'Una empresa de Girona adopta IA').image, './assets/radar-sense-camp-image-20261011.jpg', 'la xarxa de seguretat enllaça la imatge generada');
  assert.ok(!/_slug/.test(radarText), 'el camp intern _slug no arriba mai al contracte públic IA_RADAR');
});

test('les entrades antigues del radar sense imatge la recuperen de l’hemeroteca', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const { mkdir } = await import('node:fs/promises');
  await mkdir(join(root, 'assets'), { recursive: true });
  await mkdir(join(root, 'state'), { recursive: true });
  await writeFile(join(root, 'assets', 'bsc-antiga-20261008.jpg'), 'x', 'utf8');
  await writeFile(join(root, 'radar.js'), `window.IA_RADAR = ${JSON.stringify([
    { place: 'Barcelona', category: 'RECERCA', date: '08.10.2026', title: 'El BSC fa una cosa antiga', summary: 'Resum.', url: 'https://example.com/bsc-antiga' },
    { place: 'Lleida', category: 'IA I SOCIETAT', date: '07.10.2026', title: 'Sense rastre a l’hemeroteca', summary: 'Resum.', url: 'https://example.com/sense-rastre' },
    { place: 'Girona', category: 'IA I SOCIETAT', date: '06.10.2026', title: 'Imatge esborrada del servidor', summary: 'Resum.', url: 'https://example.com/esborrada' }
  ])};\n`, 'utf8');
  await writeFile(join(root, 'state', 'archive.json'), JSON.stringify({ items: [
    { ...story(40), title: 'El BSC fa una cosa antiga', sourceUrl: 'https://example.com/bsc-antiga', image: './assets/bsc-antiga-20261008.jpg', editionDate: '2026-10-08' },
    { ...story(41), title: 'Imatge esborrada del servidor', sourceUrl: 'https://example.com/esborrada', image: './assets/ja-no-hi-es.jpg', editionDate: '2026-10-06' }
  ] }), 'utf8');
  await writeFile(join(root, 'batch.json'), JSON.stringify([story(1), story(2), story(3), story(5), story(7)]), 'utf8');
  const result = run(['ingest-news', '--input', join(root, 'batch.json'), '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-10-11'], root);
  assert.equal(result.status, 0, result.stderr);
  const radar = parseAssignment(await readFile(join(root, 'radar.js'), 'utf8'));
  assert.equal(radar.find(item => item.title === 'El BSC fa una cosa antiga').image, './assets/bsc-antiga-20261008.jpg', 'recupera la imatge de l’hemeroteca');
  assert.ok(!radar.find(item => item.title === 'Sense rastre a l’hemeroteca').image, 'sense coincidència no s’inventa cap imatge');
  assert.ok(!radar.find(item => item.title === 'Imatge esborrada del servidor').image, 'no enllaça una imatge que ja no existeix');
});

test('en canviar de dia arxiva l’edició anterior a data/arxiu.json', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const first = join(root, 'first.json');
  const second = join(root, 'second.json');
  await writeFile(first, JSON.stringify(Array.from({ length: 5 }, (_, index) => story(index + 1))), 'utf8');
  await writeFile(second, JSON.stringify(Array.from({ length: 5 }, (_, index) => story(index + 6))), 'utf8');
  assert.equal(run(['ingest-news', '--input', first, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-07-17'], root).status, 0);
  assert.equal(run(['ingest-news', '--input', second, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-07-18'], root).status, 0);
  const arxiu = JSON.parse(await readFile(join(root, 'data', 'arxiu.json'), 'utf8'));
  assert.equal(arxiu.editions[0].date, '17.07.2026');
  assert.equal(arxiu.editions[0].items.length, 5);
  // Un segon canvi de dia no duplica l'edició arxivada.
  const third = join(root, 'third.json');
  await writeFile(third, JSON.stringify([story(11)]), 'utf8');
  assert.equal(run(['ingest-news', '--input', third, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-07-19'], root).status, 0);
  const arxiu2 = JSON.parse(await readFile(join(root, 'data', 'arxiu.json'), 'utf8'));
  assert.equal(arxiu2.editions.filter(e => e.date === '17.07.2026').length, 1);
});

test('un lot amb una notícia sense imatge és vàlid, però aquesta no es publica (23.10.2026)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const input = join(root, 'batch.json');
  const senseImatge = story(1);
  delete senseImatge.image;
  await writeFile(input, JSON.stringify([senseImatge, story(2)]), 'utf8');
  const result = run(['ingest-news', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-07-17'], root);
  assert.equal(result.status, 0, result.stderr);
  const articles = JSON.parse(await readFile(join(root, 'data', 'articles.json'), 'utf8'));
  assert.equal(articles.items.length, 1);
  assert.equal(articles.items[0].image, './assets/noticia-2.jpg');
  const latest = JSON.parse(await readFile(join(root, 'content', 'latest.json'), 'utf8'));
  assert.deepEqual(Object.keys(latest.items[0]).sort(), ['category', 'excerpt', 'read', 'title']);
});

test('valida i publica les peces editorials setmanals', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const analysis = join(root, 'analysis.json');
  const reflection = join(root, 'reflection.json');
  await writeFile(analysis, JSON.stringify({ title: 'Una anàlisi de prova', excerpt: 'Context i criteri per entendre el canvi.' }), 'utf8');
  await writeFile(reflection, JSON.stringify({
    title: 'Una reflexió de prova',
    dek: 'Una idea per continuar pensant.',
    body: ['Primer paràgraf.', 'Segon paràgraf.']
  }), 'utf8');
  const analysisResult = run(['ingest-editorial', '--type', 'analysis', '--input', analysis, '--public-dir', root, '--state-dir', join(root, 'state')], root);
  const reflectionResult = run(['ingest-editorial', '--type', 'reflection', '--input', reflection, '--public-dir', root, '--state-dir', join(root, 'state')], root);
  assert.equal(analysisResult.status, 0, analysisResult.stderr);
  assert.equal(reflectionResult.status, 0, reflectionResult.stderr);
  assert.match(await readFile(join(root, 'analysis.js'), 'utf8'), /window\.IA_ANALYSIS/);
  assert.match(await readFile(join(root, 'reflection.js'), 'utf8'), /window\.IA_REFLECTION/);
});

// ── Arxiu de l'anàlisi (08.09.2026) ─────────────────────────────────────────
// Fins avui l'anàlisi era l'única peça de la casa sense arxiu: la nova
// sobreescrivia l'anterior i la vella desapareixia del web.

function analysisPayload(n, extra = {}) {
  return {
    title: `Anàlisi ${n}`,
    excerpt: `Entradeta de l'anàlisi ${n}.`,
    body: [`Primer paràgraf de l'anàlisi ${n}.`, `Segon paràgraf de l'anàlisi ${n}.`],
    date: `0${n}.09.2026`,
    ...extra
  };
}

async function publicaAnalisi(root, payload) {
  const input = join(root, `analysis-${payload.title.replace(/\W+/g, '-')}.json`);
  await writeFile(input, JSON.stringify(payload), 'utf8');
  return run(['ingest-editorial', '--type', 'analysis', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state')], root);
}

test('l’anàlisi vigent passa a l’arxiu quan n’arriba una de nova', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  assert.equal((await publicaAnalisi(root, analysisPayload(1))).status, 0);
  assert.equal((await publicaAnalisi(root, analysisPayload(2))).status, 0);
  const vigent = JSON.parse((await readFile(join(root, 'analysis.js'), 'utf8')).match(/= ([\s\S]+);\n$/)[1]);
  const arxiu = parseAssignment(await readFile(join(root, 'analysis-arxiu.js'), 'utf8'));
  assert.equal(vigent.title, 'Anàlisi 2');
  assert.equal(arxiu.length, 1);
  assert.equal(arxiu[0].title, 'Anàlisi 1');
  // L'arxiu ha de conservar la peça sencera, no només el titular.
  assert.equal(arxiu[0].body.length, 2);
});

test('reingerir la mateixa anàlisi no la duplica ni la deixa alhora vigent i arxivada', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  await publicaAnalisi(root, analysisPayload(1));
  await publicaAnalisi(root, analysisPayload(2));
  // «Run workflow» a mà: el workflow reingereix sempre, també sense canvis.
  await publicaAnalisi(root, analysisPayload(2));
  const arxiu = parseAssignment(await readFile(join(root, 'analysis-arxiu.js'), 'utf8'));
  assert.equal(arxiu.length, 1);
  assert.equal(arxiu.filter(item => item.title === 'Anàlisi 2').length, 0);
});

function quadernPayload(n) {
  return {
    title: `Quadern ${n}`,
    dek: `Entradeta del quadern ${n}.`,
    body: [`Primer paràgraf del quadern ${n}.`, `Segon paràgraf del quadern ${n}.`],
    date: `1${n}.09.2026`
  };
}

async function publicaQuadern(root, payload) {
  const input = join(root, `reflection-${payload.title.replace(/\W+/g, '-')}.json`);
  await writeFile(input, JSON.stringify(payload), 'utf8');
  return run(['ingest-editorial', '--type', 'reflection', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state')], root);
}

test('el quadern vigent passa a quadern-arxiu.js quan n’arriba un de nou', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  assert.equal((await publicaQuadern(root, quadernPayload(1))).status, 0);
  assert.equal((await publicaQuadern(root, quadernPayload(2))).status, 0);
  const vigent = JSON.parse((await readFile(join(root, 'reflection.js'), 'utf8')).match(/= ([\s\S]+);\n$/)[1]);
  const arxiu = parseAssignment(await readFile(join(root, 'quadern-arxiu.js'), 'utf8'));
  assert.equal(vigent.title, 'Quadern 2');
  assert.equal(arxiu.length, 1);
  assert.equal(arxiu[0].title, 'Quadern 1');
  assert.equal(arxiu[0].body.length, 2);
  // L'anàlisi i el quadern tenen arxius separats.
  await assert.rejects(readFile(join(root, 'analysis-arxiu.js'), 'utf8'));
});

test('reingerir el mateix quadern no el duplica ni el deixa alhora vigent i arxivat', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  await publicaQuadern(root, quadernPayload(1));
  await publicaQuadern(root, quadernPayload(2));
  await publicaQuadern(root, quadernPayload(2));
  const arxiu = parseAssignment(await readFile(join(root, 'quadern-arxiu.js'), 'utf8'));
  assert.equal(arxiu.length, 1);
  assert.equal(arxiu.filter(item => item.title === 'Quadern 2').length, 0);
});

test('l’arxiu d’anàlisis es queda en 52 peces', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  for (let i = 1; i <= 55; i += 1) {
    const r = await publicaAnalisi(root, { ...analysisPayload(1), title: `Anàlisi ${i}`, date: '01.09.2026' });
    assert.equal(r.status, 0, r.stderr);
  }
  const arxiu = parseAssignment(await readFile(join(root, 'analysis-arxiu.js'), 'utf8'));
  assert.equal(arxiu.length, 52);
  assert.equal(arxiu[0].title, 'Anàlisi 54');
});

test('una anàlisi que declara una il·lustració inexistent no es publica', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const { mkdir } = await import('node:fs/promises');
  const fallida = await publicaAnalisi(root, analysisPayload(1, { image: './assets/no-hi-es.jpg', alt: 'Una il·lustració que no existeix enlloc.' }));
  assert.equal(fallida.status, 1);
  assert.match(fallida.stderr, /no existeix/);
  await mkdir(join(root, 'assets'), { recursive: true });
  await writeFile(join(root, 'assets', 'hi-es.jpg'), 'jpg', 'utf8');
  const bona = await publicaAnalisi(root, analysisPayload(1, { image: './assets/hi-es.jpg', alt: 'Una il·lustració que sí que existeix.' }));
  assert.equal(bona.status, 0, bona.stderr);
  assert.match(await readFile(join(root, 'analysis.js'), 'utf8'), /hi-es\.jpg/);
});

test('publica una fotografia diària només si existeix i té metadades accessibles', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const imageDir = join(root, 'assets');
  const { mkdir } = await import('node:fs/promises');
  await mkdir(imageDir, { recursive: true });
  await writeFile(join(imageDir, 'daily.jpg'), 'imatge-de-prova', 'utf8');
  const input = join(root, 'daily-image.json');
  await writeFile(input, JSON.stringify({
    date: '2026-07-17',
    image: './assets/daily.jpg',
    alt: 'Dues persones conversen davant d’un ordinador en una biblioteca.',
    kicker: 'IA × Societat',
    title: 'La tecnologia també és una conversa',
    caption: 'Una mirada humana a la transformació digital.',
    credit: 'Imatge editorial generada amb IA'
  }), 'utf8');
  const result = run(['ingest-daily-image', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state')], root);
  assert.equal(result.status, 0, result.stderr);
  assert.match(await readFile(join(root, 'daily-image.js'), 'utf8'), /window\.IA_DAILY_IMAGE/);
});

test('una notícia d’empresa catalana (CaixaBank) es deriva al radar encara que no porti cap topònim', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const input = join(root, 'batch.json');
  const caixabank = {
    ...story(1),
    slug: 'caixabank-unitat-ciberseguretat-ia',
    sourceUrl: 'https://example.com/caixabank-ciberseguretat',
    category: 'SEGURETAT',
    title: 'CaixaBank crea una unitat de ciberseguretat per a la intel·ligència artificial',
    excerpt: 'L’entitat financera integra la nova unitat dins de CaixaBank Tech.'
  };
  const global1 = { ...story(2), slug: 'noticia-global-ia', sourceUrl: 'https://example.com/global-radar', title: 'Un laboratori presenta un model nou', excerpt: 'Anunci global sense vincle local.' };
  await writeFile(input, JSON.stringify([caixabank, global1, story(3), story(5), story(7)]), 'utf8');
  assert.equal(run(['ingest-news', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-07-24'], root).status, 0);

  const radar = parseAssignment(await readFile(join(root, 'radar.js'), 'utf8'));
  assert.ok(radar.some(item => item.title.startsWith('CaixaBank crea una unitat')), 'la notícia de CaixaBank entra al radar per nom d’entitat catalana');
  assert.equal(radar.find(item => item.title.startsWith('CaixaBank')).category, 'SEGURETAT', 'la categoria SEGURETAT es conserva al radar');
  assert.ok(!radar.some(item => item.title === 'Un laboratori presenta un model nou'), 'les notícies globals continuen fora del radar');

  const feed = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.ok(feed.some(item => item.slug === 'caixabank-unitat-ciberseguretat-ia'), 'la notícia catalana també surt al feed (va als dos llocs)');
});

test('una notícia global que diu «la caixa» en sentit de tresoreria NO es cola al radar', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const input = join(root, 'batch.json');
  // Cas real del 30.07.2026: 'la caixa' era a LOCAL_TERMS i la comparació no
  // distingeix majúscules, així que aquest titular de Meta va entrar al radar.
  const meta = {
    ...story(1),
    slug: 'meta-resultats-ia-caixa',
    sourceUrl: 'https://example.com/meta-resultats',
    category: 'EMPRESA',
    title: 'Meta guanya un 28% més però l’aposta per la IA li asseca la caixa',
    excerpt: 'L’acció cau fins a un 10% després de presentar resultats.'
  };
  const catalana = {
    ...story(2),
    slug: 'fundacio-la-caixa-beques-ia',
    sourceUrl: 'https://example.com/fundacio-la-caixa',
    category: 'EMPRESA',
    title: 'La Fundació la Caixa amplia les beques de recerca en intel·ligència artificial',
    excerpt: 'La convocatòria creix un 20% respecte de l’any passat.'
  };
  await writeFile(input, JSON.stringify([meta, catalana, story(3), story(5), story(7)]), 'utf8');
  assert.equal(run(['ingest-news', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-07-30'], root).status, 0);

  const radar = parseAssignment(await readFile(join(root, 'radar.js'), 'utf8'));
  assert.ok(!radar.some(item => item.title.startsWith('Meta guanya')), 'la notícia global de Meta no entra al radar per la paraula «caixa»');
  assert.ok(radar.some(item => item.title.startsWith('La Fundació la Caixa')), 'la Fundació la Caixa sí que es deriva al radar');
});

test('les peces catalanes sense cap terme de LOCAL_TERMS entren al radar amb seccio "catalunya" o pels termes nous', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const input = join(root, 'batch.json');
  // Casos reals del 29 i el 30.09.2026: cap de les dues peces no es va derivar al radar.
  const govern = {
    ...story(1),
    slug: 'govern-veto-ia-menors-14-anys-escola-llei',
    sourceUrl: 'https://example.com/govern-veto',
    category: 'EDUCACIÓ',
    title: 'El Govern vol prohibir la IA als alumnes menors de 14 anys a l’escola i prepara una llei de benestar digital',
    excerpt: 'L’Executiu preveu tenir l’avantprojecte de llei el març del 2027.',
    body: 'La portaveu del Govern ha explicat que la mesura afectaria els centres que depenen del Departament d’Educació de la Generalitat.',
    seccio: 'catalunya'
  };
  const mossos = {
    ...story(2),
    slug: 'mossos-lectio-ia-predictiva-bcn-desperta',
    sourceUrl: 'https://example.com/mossos-lectio',
    category: 'SEGURETAT',
    title: 'Interior defensa la IA per «actuar abans de qualsevol risc» i posa com a exemple els lectors de matrícules Lectio dels Mossos',
    excerpt: 'La secretària general del Departament va presentar la IA en el fòrum BCN Desperta!'
  };
  const global1 = { ...story(3), slug: 'noticia-global-ia', sourceUrl: 'https://example.com/global-radar', title: 'Un laboratori presenta un model nou', excerpt: 'Anunci global sense vincle local.' };
  await writeFile(input, JSON.stringify([govern, mossos, global1, story(5), story(7)]), 'utf8');
  assert.equal(run(['ingest-news', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-09-30'], root).status, 0);

  const radar = parseAssignment(await readFile(join(root, 'radar.js'), 'utf8'));
  assert.ok(radar.some(item => item.title.startsWith('El Govern vol prohibir')), 'seccio "catalunya" força l’entrada al radar');
  assert.ok(radar.some(item => item.title.startsWith('Interior defensa la IA')), '«Mossos» i «BCN» ja identifiquen una peça catalana');
  assert.ok(!radar.some(item => item.title === 'Un laboratori presenta un model nou'), 'les notícies globals continuen fora del radar');

  const feed = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.ok(feed.some(item => item.slug === govern.slug), 'la peça "catalunya" també surt al feed');
  assert.ok(feed.every(item => !('seccio' in item)), 'el camp intern seccio no arriba mai a IA_NEWS');
});

test('centres de dades (03.10.2026): etiqueta temàtica per a totes i radar només per a les del territori', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const input = join(root, 'batch.json');
  const molins = {
    ...story(1),
    slug: 'quetta-centre-dades-molins-rei',
    sourceUrl: 'https://example.com/quetta-molins',
    category: 'INFRAESTRUCTURA',
    title: 'Quetta obté les llicències del seu centre de dades de 10 MW a Molins de Rei',
    excerpt: 'L’empresa preveu 50 llocs de treball directes.'
  };
  const texas = {
    ...story(2),
    slug: 'openai-centre-dades-texas',
    sourceUrl: 'https://example.com/openai-texas',
    category: 'INFRAESTRUCTURA',
    title: 'OpenAI construirà un centre de dades d’un gigawatt a Texas',
    excerpt: 'El campus tindrà la seva pròpia central de gas.'
  };
  await writeFile(input, JSON.stringify([molins, texas, story(3), story(5), story(7)]), 'utf8');
  assert.equal(run(['ingest-news', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-10-03'], root).status, 0);

  const feed = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.deepEqual(feed.find(item => item.slug === molins.slug).etiquetes, ['centres-de-dades'], 'la de Molins de Rei porta l’etiqueta');
  assert.deepEqual(feed.find(item => item.slug === texas.slug).etiquetes, ['centres-de-dades'], 'la de Texas també: l’etiqueta és temàtica');
  assert.ok(!('etiquetes' in feed.find(item => item.slug === 'noticia-de-prova-3')), 'una notícia qualsevol no porta etiqueta');

  const radar = parseAssignment(await readFile(join(root, 'radar.js'), 'utf8'));
  assert.ok(radar.some(item => item.title.startsWith('Quetta obté')), '«Molins de Rei» la fa local');
  assert.ok(!radar.some(item => item.title.startsWith('OpenAI construirà')), 'un centre de dades a Texas no entra al radar');
});

// ——— La reflexió del dia (04.08.2026) ———

function reflexio(date, paragrafs = 5, extra = {}) {
  return {
    date,
    title: `El fil del ${date}`,
    dek: 'Una frase que resumeix què s’hi veu avui.',
    body: Array.from({ length: paragrafs }, (_, index) =>
      `Paràgraf ${index + 1} del balanç del dia, escrit a partir de les notícies publicades avui.`),
    ...extra
  };
}

function parseObjectAssignment(text) {
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
}

test('publica la reflexió del dia i fa rodar l’arxiu quan canvia de dia', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  const primer = join(root, 'reflexio-1.json');
  await writeFile(primer, JSON.stringify(reflexio('2026-08-04', 5, {
    signals: [
      { title: 'Una notícia del dia', slug: 'una-noticia-del-dia' },
      { title: 'Un senyal del radar', url: 'https://example.com/senyal' },
      { title: 'Sense enllaç vàlid', slug: 'Slug Invàlid' }
    ]
  })), 'utf8');
  assert.equal(run(['ingest-daily-reflection', '--input', primer, '--public-dir', root, '--state-dir', state], root).status, 0);

  const vigent = parseObjectAssignment(await readFile(join(root, 'reflexio-diaria.js'), 'utf8'));
  assert.equal(vigent.date, '2026-08-04');
  assert.equal(vigent.body.length, 5);
  assert.equal(vigent.read, '2 MIN', 'el temps de lectura es calcula sol si no ve donat (mínim 2 minuts)');
  assert.equal(vigent.signals.length, 3, 'un slug invàlid no descarta el senyal, només l’enllaç');
  assert.equal(vigent.signals[0].slug, 'una-noticia-del-dia');
  assert.equal(vigent.signals[1].url, 'https://example.com/senyal');
  assert.ok(!vigent.signals[2].slug && !vigent.signals[2].url, 'un slug amb espais no arriba mai a l’HTML');
  assert.deepEqual(parseAssignment(await readFile(join(root, 'reflexions-arxiu.js'), 'utf8')), [], 'el primer dia l’arxiu queda buit');

  const segon = join(root, 'reflexio-2.json');
  await writeFile(segon, JSON.stringify(reflexio('2026-08-05', 6)), 'utf8');
  assert.equal(run(['ingest-daily-reflection', '--input', segon, '--public-dir', root, '--state-dir', state], root).status, 0);

  assert.equal(parseObjectAssignment(await readFile(join(root, 'reflexio-diaria.js'), 'utf8')).date, '2026-08-05');
  const arxiu = parseAssignment(await readFile(join(root, 'reflexions-arxiu.js'), 'utf8'));
  assert.equal(arxiu.length, 1, 'la reflexió d’ahir passa a l’arxiu');
  assert.equal(arxiu[0].date, '2026-08-04');
});

test('tornar a publicar la reflexió del mateix dia la substitueix sense duplicar-la', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  for (const [dia, titol] of [['2026-08-04', 'Primera'], ['2026-08-05', 'Segona'], ['2026-08-05', 'Segona corregida']]) {
    const input = join(root, `r-${titol.replace(/\s/g, '-')}.json`);
    await writeFile(input, JSON.stringify({ ...reflexio(dia), title: titol }), 'utf8');
    assert.equal(run(['ingest-daily-reflection', '--input', input, '--public-dir', root, '--state-dir', state], root).status, 0);
  }
  const vigent = parseObjectAssignment(await readFile(join(root, 'reflexio-diaria.js'), 'utf8'));
  const arxiu = parseAssignment(await readFile(join(root, 'reflexions-arxiu.js'), 'utf8'));
  assert.equal(vigent.title, 'Segona corregida');
  assert.equal(arxiu.length, 1, 'la correcció no afegeix una segona entrada del mateix dia');
  assert.equal(arxiu[0].date, '2026-08-04');
  assert.ok(!arxiu.some(item => item.date === vigent.date), 'la peça vigent mai no és alhora a l’arxiu');
});

test('rebutja una reflexió del dia sense data vàlida o massa curta', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const senseData = join(root, 'sense-data.json');
  await writeFile(senseData, JSON.stringify({ ...reflexio('2026-08-04'), date: '04.08.2026' }), 'utf8');
  const resultatData = run(['ingest-daily-reflection', '--input', senseData, '--public-dir', root, '--state-dir', join(root, 'state')], root);
  assert.equal(resultatData.status, 1);
  assert.match(resultatData.stderr, /AAAA-MM-DD/);

  const curta = join(root, 'curta.json');
  await writeFile(curta, JSON.stringify(reflexio('2026-08-04', 3)), 'utf8');
  const resultatCurta = run(['ingest-daily-reflection', '--input', curta, '--public-dir', root, '--state-dir', join(root, 'state')], root);
  assert.equal(resultatCurta.status, 1);
  assert.match(resultatCurta.stderr, /paràgrafs/);
});

// ——— Repesca programada: la guarda «pending» (07.08.2026) ———
//
// Aquests tests protegeixen el cron de content-hub.yml i reflexio-del-dia.yml.
// El risc que cobreixen: `ingest-news` no és idempotent, i una guarda que
// digués «yes» sempre convertiria la repesca en ~48 commits buits al dia.

function pending(args, cwd) {
  const result = run(args, cwd);
  return { status: result.status, veredicte: result.stdout.trim(), stderr: result.stderr };
}

test('pending(news): diu «yes» amb un lot sense ingerir i «no» un cop publicat', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  const lot = join(root, 'news-batch.json');
  await writeFile(lot, JSON.stringify(Array.from({ length: 5 }, (_, index) => story(index + 1))), 'utf8');
  const args = ['pending', '--what', 'news', '--input', lot, '--public-dir', root, '--state-dir', state];

  const abans = pending(args, root);
  assert.equal(abans.status, 0);
  assert.equal(abans.veredicte, 'yes', 'un lot que no s’ha ingerit mai és feina pendent');

  assert.equal(run(['ingest-news', '--input', lot, '--public-dir', root, '--state-dir', state, '--date', '2026-08-07'], root).status, 0);

  const despres = pending(args, root);
  assert.equal(despres.status, 0);
  assert.equal(despres.veredicte, 'no', 'un cop publicat, la repesca no ha de tornar a ingerir');
});

test('pending(news): «no» encara que hagi canviat el dia — el que compta és si les notícies són publicades', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  const lot = join(root, 'news-batch.json');
  await writeFile(lot, JSON.stringify(Array.from({ length: 5 }, (_, index) => story(index + 1))), 'utf8');
  assert.equal(run(['ingest-news', '--input', lot, '--public-dir', root, '--state-dir', state, '--date', '2026-08-06'], root).status, 0);
  // Endemà: l'edició del dia és una altra, però el lot d'ahir ja és a l'arxiu.
  const veredicte = pending(['pending', '--what', 'news', '--input', lot, '--public-dir', root, '--state-dir', state], root);
  assert.equal(veredicte.veredicte, 'no', 'l’arxiu acumula entre dies i evita reingerir un lot vell');
});

test('pending(news): un lot ingerit a mitges es considera pendent', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  const primer = join(root, 'primer.json');
  const segon = join(root, 'segon.json');
  await writeFile(primer, JSON.stringify(Array.from({ length: 5 }, (_, index) => story(index + 1))), 'utf8');
  await writeFile(segon, JSON.stringify([story(3), story(4), story(98), story(99), story(100)]), 'utf8');
  assert.equal(run(['ingest-news', '--input', primer, '--public-dir', root, '--state-dir', state, '--date', '2026-08-07'], root).status, 0);
  const veredicte = pending(['pending', '--what', 'news', '--input', segon, '--public-dir', root, '--state-dir', state], root);
  assert.equal(veredicte.veredicte, 'yes', 'si en falta una de sola, el lot encara és feina pendent');
  assert.match(veredicte.stderr, /noticia-de-prova-98/);
});

test('pending(news): un lot només de radar no dispara la repesca', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const lot = join(root, 'nomes-radar.json');
  await writeFile(lot, JSON.stringify([{ ...story(1), seccio: 'radar' }, { ...story(2), seccio: 'radar' }]), 'utf8');
  const veredicte = pending(['pending', '--what', 'news', '--input', lot, '--public-dir', root, '--state-dir', join(root, 'state')], root);
  assert.equal(veredicte.status, 0);
  assert.equal(veredicte.veredicte, 'no', 'els senyals de radar no deixen rastre a l’arxiu: millor no reingerir en bucle');
});

test('pending: sense fitxer d’entrada no hi ha feina, i no és cap error', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  for (const what of ['news', 'daily-reflection']) {
    const veredicte = pending(['pending', '--what', what, '--input', join(root, 'no-hi-es.json'), '--public-dir', root, '--state-dir', join(root, 'state')], root);
    assert.equal(veredicte.status, 0, `pending(${what}) no ha de fallar si no hi ha fitxer`);
    assert.equal(veredicte.veredicte, 'no');
  }
});

test('pending(daily-reflection): compara la data pendent amb la publicada', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  const ahir = join(root, 'ahir.json');
  const avui = join(root, 'avui.json');
  await writeFile(ahir, JSON.stringify(reflexio('2026-08-06')), 'utf8');
  await writeFile(avui, JSON.stringify(reflexio('2026-08-07')), 'utf8');

  const senseRes = pending(['pending', '--what', 'daily-reflection', '--input', ahir, '--public-dir', root, '--state-dir', state], root);
  assert.equal(senseRes.veredicte, 'yes', 'si no hi ha cap reflexió publicada, la pendent és feina');

  assert.equal(run(['ingest-daily-reflection', '--input', ahir, '--public-dir', root, '--state-dir', state], root).status, 0);
  assert.equal(pending(['pending', '--what', 'daily-reflection', '--input', ahir, '--public-dir', root, '--state-dir', state], root).veredicte, 'no',
    'la del 06 ja és publicada: la repesca no la torna a escriure');
  assert.equal(pending(['pending', '--what', 'daily-reflection', '--input', avui, '--public-dir', root, '--state-dir', state], root).veredicte, 'yes',
    'la del 07 encara no hi és: això és exactament l’incident del 06.08');
});

test('pending: un fitxer corrupte falla en comptes de callar', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const trencat = join(root, 'trencat.json');
  await writeFile(trencat, '{ això no és JSON', 'utf8');
  const veredicte = pending(['pending', '--what', 'news', '--input', trencat, '--public-dir', root, '--state-dir', join(root, 'state')], root);
  assert.equal(veredicte.status, 1, 'val més que el cron es queixi que no pas que ignori un lot il·legible');
});

test('pending: --what desconegut és un error', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  assert.equal(pending(['pending', '--what', 'fotografia', '--input', join(root, 'x.json')], root).status, 1);
});

// ── Memòria de la fotografia editorial del dia (14.08.2026) ──────────────────

async function fotografia(root, date, eixos = {}) {
  const { mkdir } = await import('node:fs/promises');
  await mkdir(join(root, 'assets'), { recursive: true });
  await writeFile(join(root, 'assets', `daily-${date}.jpg`), 'imatge-de-prova', 'utf8');
  const input = join(root, `daily-image-${date}.json`);
  await writeFile(input, JSON.stringify({
    date,
    image: `./assets/daily-${date}.jpg`,
    alt: `Descripció accessible de la fotografia del ${date}.`,
    kicker: 'IA × Societat',
    title: `Fotografia del ${date}`,
    caption: 'Una frase que connecta la imatge amb el tema del dia.',
    credit: 'Imatge editorial generada amb IA',
    ...eixos
  }), 'utf8');
  return input;
}

function recents(args, cwd) {
  const result = run(['imatges-recents', ...args, '--json'], cwd);
  return { status: result.status, stderr: result.stderr, dades: result.status === 0 ? JSON.parse(result.stdout) : null };
}

test('la fotografia del dia queda apuntada a l’historial amb els tres eixos', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  const input = await fotografia(root, '2026-08-14', { tema: 'esport', escenari: 'pavelló municipal', subjecte: 'entrenadora' });
  assert.equal(run(['ingest-daily-image', '--input', input, '--public-dir', root, '--state-dir', state], root).status, 0);

  const historial = JSON.parse(await readFile(join(state, 'daily-images.json'), 'utf8'));
  assert.equal(historial.items.length, 1);
  assert.deepEqual(
    { ...historial.items[0], title: undefined, alt: undefined },
    { date: '2026-08-14', tema: 'esport', escenari: 'pavelló municipal', subjecte: 'entrenadora', title: undefined, alt: undefined }
  );
});

test('tornar a publicar la fotografia del mateix dia substitueix l’entrada, no la duplica', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  const primera = await fotografia(root, '2026-08-14', { tema: 'esport', escenari: 'pavelló municipal', subjecte: 'entrenadora' });
  assert.equal(run(['ingest-daily-image', '--input', primera, '--public-dir', root, '--state-dir', state], root).status, 0);
  await writeFile(primera, JSON.stringify({
    ...JSON.parse(await readFile(primera, 'utf8')), tema: 'llengua', escenari: 'ràdio local', subjecte: 'locutora'
  }), 'utf8');
  assert.equal(run(['ingest-daily-image', '--input', primera, '--public-dir', root, '--state-dir', state], root).status, 0);

  const historial = JSON.parse(await readFile(join(state, 'daily-images.json'), 'utf8'));
  assert.equal(historial.items.length, 1, 'una correcció del mateix dia no pot deixar dues entrades');
  assert.equal(historial.items[0].tema, 'llengua');
});

test('una fotografia sense els eixos es publica igualment: val més la portada que la memòria', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  const input = await fotografia(root, '2026-08-14');
  const result = run(['ingest-daily-image', '--input', input, '--public-dir', root, '--state-dir', state], root);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /falta el camp "tema"/, 'però ha de quedar constància al log');
  const historial = JSON.parse(await readFile(join(state, 'daily-images.json'), 'utf8'));
  assert.equal(historial.items[0].tema, '');
  assert.equal(historial.items[0].title, 'Fotografia del 2026-08-14');
});

test('imatges-recents veta els temes dels últims 12 dies i deixa lliure la resta de la roda', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  for (const [date, tema] of [['2026-08-01', 'camp-i-mar'], ['2026-08-13', 'salut'], ['2026-08-14', 'gent-gran-i-cures']]) {
    const input = await fotografia(root, date, { tema, escenari: `escenari ${date}`, subjecte: `subjecte ${date}` });
    assert.equal(run(['ingest-daily-image', '--input', input, '--public-dir', root, '--state-dir', state], root).status, 0);
  }

  const { dades } = recents(['--state-dir', state, '--date', '2026-08-15'], root);
  assert.deepEqual(dades.temesVetats, ['gent-gran-i-cures', 'salut']);
  assert.ok(!dades.temesLliures.includes('salut'));
  assert.ok(dades.temesLliures.includes('camp-i-mar'), 'el tema de fa 14 dies torna a ser lliure');
  assert.equal(dades.temesVetats.length + dades.temesLliures.length, 16, 'la roda temàtica és tancada');
});

test('imatges-recents aplica finestres diferents a l’escenari (90 dies) i al subjecte (60)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  const input = await fotografia(root, '2026-06-01', { tema: 'camp-i-mar', escenari: 'Cuina de casa', subjecte: 'Dona Gran' });
  assert.equal(run(['ingest-daily-image', '--input', input, '--public-dir', root, '--state-dir', state], root).status, 0);

  const { dades } = recents(['--state-dir', state, '--date', '2026-08-14'], root);
  assert.deepEqual(dades.escenarisVetats, ['cuina-de-casa'], 'fa 74 dies: encara veta l’escenari');
  assert.deepEqual(dades.subjectesVetats, [], 'fa 74 dies: el subjecte ja torna a ser lliure');
});

test('imatges-recents veta l’ofici i el lloc encara que la frase sigui diferent', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  const input = await fotografia(root, '2026-11-18', { tema: 'ciutat', escenari: 'cotxeres d’autobusos', subjecte: 'mecànica i conductor d’autobús' });
  assert.equal(run(['ingest-daily-image', '--input', input, '--public-dir', root, '--state-dir', state], root).status, 0);

  const { dades } = recents(['--state-dir', state, '--date', '2026-12-08'], root);
  assert.ok(dades.paraulesVetades.includes('mecanica'), JSON.stringify(dades.paraulesVetades));
  assert.ok(dades.paraulesVetades.includes('cotxeres'));
  assert.ok(!dades.paraulesVetades.includes('i'), 'les paraules buides no vetan res');

  const segona = await fotografia(root, '2026-12-08', { tema: 'ciutat', escenari: 'taller de bicicletes', subjecte: 'mecànics de bicicletes' });
  const result = run(['ingest-daily-image', '--input', segona, '--public-dir', root, '--state-dir', state], root);
  assert.equal(result.status, 0, 'avisa però publica igualment');
  assert.match(result.stderr, /repeteix ofici o lloc.*mecanica/);
});

test('imatges-recents compara sense accents ni majúscules', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  const input = await fotografia(root, '2026-08-14', { tema: 'Educació', escenari: 'Aula de FP', subjecte: 'Alumnes' });
  assert.equal(run(['ingest-daily-image', '--input', input, '--public-dir', root, '--state-dir', state], root).status, 0);
  const { dades } = recents(['--state-dir', state, '--date', '2026-08-15'], root);
  assert.deepEqual(dades.temesVetats, ['educacio'], '«Educació» i «educacio» són el mateix tema');
  assert.deepEqual(dades.escenarisVetats, ['aula-de-fp']);
});

test('imatges-recents sense historial no falla: només diu que tota la roda és lliure', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const { status, dades } = recents(['--state-dir', join(root, 'state'), '--date', '2026-08-15'], root);
  assert.equal(status, 0);
  assert.equal(dades.items.length, 0);
  assert.equal(dades.temesLliures.length, 16);
});

test('--dies només retalla la llista, mai els vetos', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  const input = await fotografia(root, '2026-08-05', { tema: 'cultura', escenari: 'sala de concerts', subjecte: 'tècnica de so' });
  assert.equal(run(['ingest-daily-image', '--input', input, '--public-dir', root, '--state-dir', state], root).status, 0);

  const { dades } = recents(['--state-dir', state, '--date', '2026-08-14', '--dies', '3'], root);
  assert.equal(dades.items.length, 0, 'amb --dies 3 no es llista res de fa nou dies…');
  assert.deepEqual(dades.temesVetats, ['cultura'], '…però el tema segueix vetat');
  assert.deepEqual(dades.subjectesVetats, ['tecnica-de-so']);
});

// ── Fotografies reals amb llicència (27.09.2026) ─────────────────────────────
test('una foto amb llicència (-foto.jpg) conserva el crèdit fins a news.js i articles.json', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const input = join(root, 'batch.json');
  const foto = {
    ...story(1),
    image: './assets/noticia-1-20260926-foto.jpg',
    imageCredit: 'Arnau Carbonell / Generalitat de Catalunya',
    imageLicense: 'CC0',
    imageSourceUrl: 'https://govern.cat/gov/notes-premsa/1/x',
    imageFetch: 'https://cdn-govern.watchity.net/govern/images/1.jpg'
  };
  await writeFile(input, JSON.stringify([foto, story(2)]), 'utf8');
  const result = run(['ingest-news', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-09-26'], root);
  assert.equal(result.status, 0, result.stderr);
  const published = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  const item = published.find(story => story.slug === 'noticia-de-prova-1');
  assert.equal(item.imageCredit, 'Arnau Carbonell / Generalitat de Catalunya');
  assert.equal(item.imageLicense, 'CC0');
  assert.equal(item.imageSourceUrl, 'https://govern.cat/gov/notes-premsa/1/x');
  assert.equal(item.imageFetch, undefined, 'el camp intern no arriba mai al web');
  const articles = JSON.parse(await readFile(join(root, 'data', 'articles.json'), 'utf8'));
  assert.equal(articles.items.find(story => story.slug === 'noticia-de-prova-1').imageCredit, item.imageCredit);
  assert.equal(published.find(story => story.slug === 'noticia-de-prova-2').imageCredit, undefined);
});

test('un crèdit de foto damunt d’una il·lustració (sense -foto) es descarta', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const input = join(root, 'batch.json');
  const falsa = { ...story(1), imageCredit: 'Algú', imageLicense: 'CC0', imageSourceUrl: 'https://govern.cat/x' };
  const sensImatge = { ...story(2), imageCredit: 'Algú', imageLicense: 'CC0' };
  delete sensImatge.image;
  await writeFile(input, JSON.stringify([falsa, sensImatge]), 'utf8');
  const result = run(['ingest-news', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-09-26'], root);
  assert.equal(result.status, 0, result.stderr);
  for (const item of parseAssignment(await readFile(join(root, 'news.js'), 'utf8'))) {
    assert.equal(item.imageCredit, undefined, item.slug);
    assert.equal(item.imageLicense, undefined, item.slug);
    assert.equal(item.imageSourceUrl, undefined, item.slug);
  }
});

test('fotos-llicencia.py passa les seves proves sense xarxa', () => {
  const py = resolve(import.meta.dirname, '..', 'scripts', 'fotos-llicencia.py');
  const result = spawnSync('python3', [py, '--self-test'], { encoding: 'utf8' });
  if (result.error?.code === 'ENOENT') return; // sense python3 no hi ha res a provar
  if (/No module named 'PIL'/.test(result.stderr)) return; // Pillow s'instal·la al workflow només si cal
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /\d+ proves OK/);
});

// ── Vídeos associats (prova pilot des del 06.10.2026) ─────────────────────────
test('publica un vídeo verificat i el conserva en el lot següent', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const first = join(root, 'first.json');
  const second = join(root, 'second.json');
  const items = Array.from({ length: 5 }, (_, index) => story(index + 1));
  items[0].video = {
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s',
    idioma: 'EN',
    resum: 'Resum en català del vídeo.',
    titol: 'Títol real',
    canal: 'Canal oficial',
    canalUrl: 'https://www.youtube.com/@canal',
    verificat: '2026-10-06'
  };
  await writeFile(first, JSON.stringify(items), 'utf8');
  await writeFile(second, JSON.stringify(Array.from({ length: 5 }, (_, index) => story(index + 6))), 'utf8');
  const args = file => ['ingest-news', '--input', file, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-10-06'];
  assert.equal(run(args(first), root).status, 0);
  assert.equal(run(args(second), root).status, 0);
  const published = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  const withVideo = published.find(item => item.slug === 'noticia-de-prova-1');
  assert.deepEqual(withVideo.video, {
    id: 'dQw4w9WgXcQ',
    verificat: '2026-10-06',
    titol: 'Títol real',
    canal: 'Canal oficial',
    canalUrl: 'https://www.youtube.com/@canal',
    idioma: 'en',
    resum: 'Resum en català del vídeo.'
  });
  assert.equal(published.filter(item => item.video).length, 1);
  const articles = JSON.parse(await readFile(join(root, 'data', 'articles.json'), 'utf8'));
  assert.equal(articles.items.find(item => item.slug === 'noticia-de-prova-1').video.id, 'dQw4w9WgXcQ');
});

test('descarta sense aturar el lot els vídeos no verificats o amb URL dolenta', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const input = join(root, 'batch.json');
  const items = Array.from({ length: 5 }, (_, index) => story(index + 1));
  items[0].video = { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', idioma: 'en', resum: 'Sense verificar.' };
  items[1].video = { url: 'https://vimeo.com/12345', verificat: '2026-10-06' };
  items[2].video = { url: 'https://www.youtube.com/@canal', verificat: '2026-10-06' };
  items[3].video = 'https://youtu.be/dQw4w9WgXcQ';
  await writeFile(input, JSON.stringify(items), 'utf8');
  const result = run(['ingest-news', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-10-06'], root);
  assert.equal(result.status, 0, result.stderr);
  const published = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.equal(published.length, 5);
  assert.equal(published.filter(item => 'video' in item).length, 0);
});

test('reconeix les adreces de YouTube i rebutja les altres', async () => {
  const { youtubeId } = await import(resolve(import.meta.dirname, '..', 'scripts', 'videos.mjs'));
  assert.equal(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://youtu.be/dQw4w9WgXcQ?si=abc'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://www.youtube.com/live/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://m.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://www.youtube.com/@OpenAI'), '');
  assert.equal(youtubeId('https://www.youtube.com/playlist?list=PL123'), '');
  assert.equal(youtubeId('https://evil.example/watch?v=dQw4w9WgXcQ'), '');
  assert.equal(youtubeId(''), '');
});

// --- Recollida de vídeos dels canals oficials (09.10.2026) ------------------

const recull = resolve(import.meta.dirname, '..', 'scripts', 'recull-videos.mjs');
const CANAL_3CAT = 'UCKseJ43xWvnywQzl6kYbf0g';
const CANAL_OPENAI = 'UCXZCJLdBC09xxGZ6gcdrc6A';

function feedXml(canalId, nom, entrades) {
  const cos = entrades.map(e => `
 <entry>
  <id>yt:video:${e.id}</id><yt:videoId>${e.id}</yt:videoId><yt:channelId>${canalId}</yt:channelId>
  <title>${e.titol}</title>
  <link rel="alternate" href="https://www.youtube.com/${e.shorts ? 'shorts/' : 'watch?v='}${e.id}"/>
  <published>${e.publicat}</published>
  <media:group><media:title>${e.titol}</media:title><media:description>${e.descripcio || ''}</media:description></media:group>
 </entry>`).join('');
  // Com el RSS real de YouTube: a la capçalera, l'identificador sense «UC».
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <yt:channelId>${canalId.replace(/^UC/, '')}</yt:channelId>
 <title>${nom}</title>${cos}
</feed>`;
}

const ARA = new Date('2026-10-09T20:00:00Z');

test('vídeos: del RSS només entren els d’IA, d’aquests dies i sense Shorts', async () => {
  const { parseFeed, seleccionaEntrades } = await import(recull);
  const xml = feedXml(CANAL_3CAT, '3CatInfo', [
    { id: 'AAAAAAAAAA1', titol: 'La IA arriba als hospitals: així funciona', publicat: '2026-10-09T10:00:00+00:00' },
    { id: 'AAAAAAAAAA2', titol: 'El temps: pluges a l&apos;Empordà', publicat: '2026-10-09T09:00:00+00:00', descripcio: 'Previsió del dia' },
    { id: 'AAAAAAAAAA3', titol: 'IA: el resum en un minut', publicat: '2026-10-09T08:00:00+00:00', shorts: true },
    { id: 'AAAAAAAAAA4', titol: 'Un algoritme a l&#39;escola', publicat: '2026-10-08T08:00:00+00:00', descripcio: 'Reportatge sobre la intel·ligència artificial a les aules' },
    { id: 'AAAAAAAAAA5', titol: 'La IA del 2025', publicat: '2026-08-01T08:00:00+00:00' },
    { id: 'AAAAAAAAAA6', titol: 'La iaia de Sabadell fa 100 anys', publicat: '2026-10-09T07:00:00+00:00' }
  ]);
  const feed = parseFeed(xml);
  assert.equal(feed.canalId, CANAL_3CAT.replace(/^UC/, ''));
  assert.equal(feed.entrades.length, 6);
  assert.equal(feed.entrades[1].titol, "El temps: pluges a l'Empordà");
  const triats = seleccionaEntrades(feed, { nom: '3CatInfo', id: CANAL_3CAT, grup: 'catala', idioma: 'ca', filtre: true }, { ara: ARA });
  assert.deepEqual(triats.map(v => v.id), ['AAAAAAAAAA1', 'AAAAAAAAAA4']);
  assert.equal(triats[0].grup, 'catala');
  assert.equal(triats[0].idioma, 'ca');
  assert.equal(triats[0].publicat, '2026-10-09T10:00:00.000Z');

  // Un canal que és tot d'IA (sense filtre) ho agafa tot, menys els Shorts i el que és vell.
  const oa = parseFeed(feedXml(CANAL_OPENAI, 'OpenAI', [
    { id: 'BBBBBBBBBB1', titol: 'How we built our new data center', publicat: '2026-10-09T10:00:00+00:00' },
    { id: 'BBBBBBBBBB2', titol: 'Shorts', publicat: '2026-10-09T10:00:00+00:00', shorts: true }
  ]));
  const triatsOa = seleccionaEntrades(oa, { nom: 'OpenAI', id: CANAL_OPENAI, grup: 'empreses', idioma: 'en', filtre: false }, { ara: ARA });
  assert.deepEqual(triatsOa.map(v => v.id), ['BBBBBBBBBB1']);
  assert.equal(triatsOa[0].idioma, 'en');
});

test('vídeos: detecta l’IA sense confondre-la amb paraules que la contenen', async () => {
  const { parlaDIA, detectaIdioma } = await import(recull);
  for (const t of ['La IA a les escoles', 'Introducing our new AI agents', 'GPT-6 explained', 'Copilot a Windows', 'Model de llenguatge en català', 'intel·ligència artificial i salut', 'Intel.ligencia artificial']) {
    assert.equal(parlaDIA(t), true, t);
  }
  for (const t of ['La iaia de Sabadell', 'Dia de la Mercè', 'Maig a Barcelona', 'Paella i arròs', 'Daily news']) {
    assert.equal(parlaDIA(t), false, t);
  }
  assert.equal(detectaIdioma('La IA arriba als hospitals amb els metges', 'en'), 'ca');
  assert.equal(detectaIdioma('La IA llega a los hospitales con los médicos', 'ca'), 'es');
  assert.equal(detectaIdioma('How the new model works for developers', 'ca'), 'en');
  assert.equal(detectaIdioma('GPT-6', 'en'), 'en');
});

test('vídeos: la fusió conserva el que ha decidit la sessió i caduca els vídeos solts', async () => {
  const { fusiona } = await import(recull);
  const existents = [
    { id: 'CCCCCCCCCC1', titol: 'Títol vell', canal: 'OpenAI', canalId: CANAL_OPENAI, grup: 'empreses', idioma: 'ca', publicat: '2026-10-08T10:00:00.000Z', noticia: 'gpt-6', noticiaTitol: 'GPT-6', resum: 'Resum.' },
    { id: 'CCCCCCCCCC2', titol: 'Solt i vell', canal: 'OpenAI', canalId: CANAL_OPENAI, grup: 'empreses', idioma: 'en', publicat: '2026-09-01T10:00:00.000Z' },
    { id: 'CCCCCCCCCC3', titol: 'Lligat i vell', canal: 'OpenAI', canalId: CANAL_OPENAI, grup: 'empreses', idioma: 'en', publicat: '2026-09-01T10:00:00.000Z', noticia: 'vella' },
    { id: 'CCCCCCCCCC4', titol: 'Exclòs', canal: 'OpenAI', canalId: CANAL_OPENAI, grup: 'empreses', idioma: 'en', publicat: '2026-10-09T10:00:00.000Z' },
    { id: 'malament', publicat: '2026-10-09T10:00:00.000Z' }
  ];
  const nous = [
    { id: 'CCCCCCCCCC1', titol: 'Títol nou', canal: 'OpenAI', canalId: CANAL_OPENAI, grup: 'empreses', idioma: 'en', publicat: '2026-10-08T10:00:00.000Z' },
    { id: 'CCCCCCCCCC5', titol: 'Nou', canal: 'OpenAI', canalId: CANAL_OPENAI, grup: 'empreses', idioma: 'en', publicat: '2026-10-09T11:00:00.000Z' }
  ];
  const fusionats = fusiona(existents, nous, { ara: ARA, exclou: new Set(['CCCCCCCCCC4']) });
  assert.deepEqual(fusionats.map(v => v.id), ['CCCCCCCCCC5', 'CCCCCCCCCC1', 'CCCCCCCCCC3']);
  const lligat = fusionats.find(v => v.id === 'CCCCCCCCCC1');
  assert.equal(lligat.titol, 'Títol nou');
  assert.equal(lligat.noticia, 'gpt-6');
  assert.equal(lligat.resum, 'Resum.');
  assert.equal(lligat.idioma, 'ca');
});

test('vídeos: les assignacions tardanes només lliguen vídeos de la llista a notícies publicades', async () => {
  const { aplicaAssignacions, lligaVideosDeNoticies } = await import(recull);
  const base = { canal: '3CatInfo', canalId: CANAL_3CAT, grup: 'catala', idioma: 'ca', publicat: '2026-10-09T10:00:00.000Z' };
  const videos = [
    { ...base, id: 'DDDDDDDDDD1', titol: 'U' },
    { ...base, id: 'DDDDDDDDDD2', titol: 'Dos', noticia: 'una-altra' },
    { ...base, id: 'DDDDDDDDDD3', titol: 'Tres' },
    { ...base, id: 'DDDDDDDDDD4', titol: 'Quatre' }
  ];
  const noticies = new Map([
    ['noticia-a', { title: 'Notícia A' }],
    ['noticia-b', { title: 'Notícia B', video: 'ZZZZZZZZZZ9' }],
    ['una-altra', { title: 'Una altra' }],
    ['noticia-c', { title: 'Notícia C', video: 'DDDDDDDDDD4', resum: 'Del lot.', idioma: 'ca' }]
  ]);
  const { aplicades, rebutjades } = aplicaAssignacions(videos, [
    { slug: 'noticia-a', video: 'https://www.youtube.com/watch?v=DDDDDDDDDD1', resum: '  Peça   del 324. ' },
    { slug: 'noticia-a', video: 'EEEEEEEEEE1' },
    { slug: 'no-existeix', video: 'DDDDDDDDDD3' },
    { slug: 'noticia-a', video: 'DDDDDDDDDD2' },
    { slug: 'noticia-b', video: 'DDDDDDDDDD3' },
    'brossa'
  ], noticies);
  assert.deepEqual(aplicades, ['DDDDDDDDDD1 → noticia-a']);
  assert.equal(rebutjades.length, 4);
  assert.equal(videos[0].noticia, 'noticia-a');
  assert.equal(videos[0].noticiaTitol, 'Notícia A');
  assert.equal(videos[0].resum, 'Peça del 324.');
  assert.equal(videos[2].noticia, undefined);

  // El vídeo que ja porta una notícia del lot també hi queda lligat.
  assert.equal(lligaVideosDeNoticies(videos, noticies), 1);
  assert.equal(videos[3].noticia, 'noticia-c');
  assert.equal(videos[3].resum, 'Del lot.');
});

test('vídeos: la comanda desa la llista i no la reescriu si no ha canviat', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-videos-'));
  const fixtures = join(root, 'fx');
  const publicDir = join(root, 'public');
  await spawnSync('mkdir', ['-p', fixtures, join(publicDir, 'data')]);
  await writeFile(join(root, 'canals.json'), JSON.stringify({
    canals: [
      { nom: '3CatInfo', id: CANAL_3CAT, grup: 'catala', idioma: 'ca', filtre: true },
      { nom: 'OpenAI', id: CANAL_OPENAI, grup: 'empreses', idioma: 'en', filtre: false },
      { nom: 'Sense RSS', id: 'UC0000000000000000000000', grup: 'ciencia', idioma: 'en', filtre: true },
      { nom: 'Dolent', id: 'no-es-un-canal', grup: 'empreses' }
    ],
    exclou: []
  }));
  const ahir = new Date(Date.now() - 86400000).toISOString();
  await writeFile(join(fixtures, `${CANAL_3CAT}.xml`), feedXml(CANAL_3CAT, '3CatInfo', [{ id: 'FFFFFFFFFF1', titol: 'La IA i el català', publicat: ahir }]));
  await writeFile(join(fixtures, `${CANAL_OPENAI}.xml`), feedXml(CANAL_OPENAI, 'OpenAI', [{ id: 'FFFFFFFFFF2', titol: 'Introducing a new model', publicat: ahir }]));
  await writeFile(join(publicDir, 'data', 'archive.json'), JSON.stringify([{ slug: 'el-catala-i-la-ia', title: 'El català i la IA' }]));
  await writeFile(join(root, 'assignats.json'), JSON.stringify([{ slug: 'el-catala-i-la-ia', video: 'FFFFFFFFFF1' }]));
  const sortida = join(publicDir, 'data', 'videos.json');
  const args = ['--canals', join(root, 'canals.json'), '--sortida', sortida, '--assignacions', join(root, 'assignats.json'),
    '--public-dir', publicDir, '--fixtures', fixtures, '--sense-miniatures'];
  const primera = spawnSync(process.execPath, [recull, ...args], { cwd: root, encoding: 'utf8' });
  assert.equal(primera.status, 0, primera.stderr);
  const dades = JSON.parse(await readFile(sortida, 'utf8'));
  assert.deepEqual(dades.videos.map(v => v.id).sort(), ['FFFFFFFFFF1', 'FFFFFFFFFF2']);
  assert.equal(dades.videos.find(v => v.id === 'FFFFFFFFFF1').noticia, 'el-catala-i-la-ia');
  assert.match(primera.stderr, /Sense RSS: RSS no llegit/);
  assert.match(primera.stderr, /canal invàlid/);

  // Un RSS d'un altre canal es rebutja (amb el prefix o sense).
  await writeFile(join(fixtures, `${CANAL_OPENAI}.xml`), feedXml(CANAL_3CAT, '3CatInfo', [{ id: 'FFFFFFFFFF9', titol: 'IA', publicat: ahir }]));
  const altre = spawnSync(process.execPath, [recull, ...args, '--dry-run'], { cwd: root, encoding: 'utf8' });
  assert.match(altre.stderr, /OpenAI: RSS no llegit \(el RSS és d'un altre canal/);
  await writeFile(join(fixtures, `${CANAL_OPENAI}.xml`), feedXml(CANAL_OPENAI, 'OpenAI', [{ id: 'FFFFFFFFFF2', titol: 'Introducing a new model', publicat: ahir }]));

  const abans = await readFile(sortida, 'utf8');
  const segona = spawnSync(process.execPath, [recull, ...args], { cwd: root, encoding: 'utf8' });
  assert.equal(segona.status, 0, segona.stderr);
  assert.match(segona.stdout, /Cap canvi/);
  assert.equal(await readFile(sortida, 'utf8'), abans);

  const candidats = spawnSync(process.execPath, [recull, '--candidats', '--sortida', sortida], { cwd: root, encoding: 'utf8' });
  assert.equal(candidats.status, 0, candidats.stderr);
  assert.match(candidats.stdout, /FFFFFFFFFF2 \| en \| OpenAI \| Introducing a new model/);
  assert.match(candidats.stdout, /ja lligat a el-catala-i-la-ia/);
});

test('vídeos: cada vídeo rep una categoria temàtica', async () => {
  const { categoritza } = await import(recull);
  const casos = {
    'Introducing GPT-6 in ChatGPT with Intelligent UI': 'models',
    'Build Plugins for ChatGPT': 'programacio',
    'Production Monitoring with Codex: Grafana, Kubernetes, & Security': 'programacio',
    'How Oracle Uses ChatGPT Work to Transform Recruitment': 'empreses',
    'Meet The Startup: Probabl: by the Creators of Scikit-Learn': 'empreses',
    'Inside Anthropic\'s molecular biology lab': 'ciencia',
    'Building low-latency remote robotics with Gemini': 'robotica',
    'Testing AI chips to survive in space': 'maquinari',
    'From deepfakes to DNA: the science of watermarking AI': 'societat',
    'La IA arriba als hospitals catalans': 'salut',
    'Nou reglament europeu: la llei d\'IA entra en vigor': 'societat',
    'Una entrevista sobre el futur': 'altres'
  };
  for (const [titol, esperada] of Object.entries(casos)) assert.equal(categoritza(titol), esperada, titol);
  // El títol mana sobre la descripció.
  assert.equal(categoritza('Build Plugins for ChatGPT', 'Our new data center and GPUs'), 'programacio');
  // Si el títol no diu res, la descripció decideix.
  assert.equal(categoritza('Episode 5', 'Inside our new data center'), 'maquinari');
});

// --- Ressò de premsa (10.10.2026) ---------------------------------------------

const premsa = resolve(import.meta.dirname, '..', 'scripts', 'recull-premsa.mjs');

function rssXml(items) {
  const cos = items.map(i => `
  <item>
   <title><![CDATA[${i.titol}]]></title>
   <link><![CDATA[${i.url}]]></link>
   <description><![CDATA[${i.entradeta || ''}]]></description>
   <guid isPermaLink="true">${i.url}</guid>
   <pubDate>${i.data}</pubDate>
  </item>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Diari</title>${cos}</channel></rss>`;
}

const ARA_PREMSA = new Date('2026-10-09T22:00:00Z');

test('premsa: detecta les peces d’IA sense confondre «llama», «Claude» ni sigles dins de paraules', async () => {
  const { parlaDIA } = await import(premsa);
  for (const t of ['La IA arriba als jutjats', 'ChatGPT ja té 900 milions d’usuaris', 'La intel·ligència artificial i el català',
    'Bruselas multa a OpenAI', 'Anthropic prohíbe insultar a su IA', 'El Govern aprova un pla d’intel·ligència artificial',
    'Les IAs generatives a l’escola', 'Un deepfake del president', 'Los modelos de lenguaje mienten', 'GPT-6 Astra']) {
    assert.equal(parlaDIA(t), true, t);
  }
  for (const t of ['Mohamed VI llama a la calma', 'Claude Monet, al Prado', 'La via de Rodalies', 'La iaia de Sabadell',
    'Géminis: el horóscopo', 'ERC veu encarrilada la candidatura', 'La Diada a Barcelona']) {
    assert.equal(parlaDIA(t), false, t);
  }
});

test('premsa: el mapa de notícies d’un diari (sitemap «news») es llegeix sencer i salta les adreces vetades', async () => {
  const { parseFeed, seleccionaEntrades, validaFonts } = await import(premsa);
  const url = (cami, titol, data, llengua = 'es') => `<url><loc>https://www.diari.cat${cami}</loc><news:news><news:publication><news:name>Diari</news:name><news:language>${llengua}</news:language></news:publication><news:publication_date>${data}</news:publication_date><news:title><![CDATA[${titol}]]></news:title></news:news><image:image><image:loc>https://img.diari.cat/x.jpg</image:loc></image:image><lastmod>2026-10-09T23:00:00+02:00</lastmod></url>`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
    ${url('/vida/20261009/1/montanero-ruta-ia.html', 'Un montañero sigue una ruta planificada con IA', '2026-10-09T20:00:00+02:00')}
    ${url('/dinero/20261009/2/gestor.html', 'Nvidia vuelve a tirar de la bolsa', '2026-10-09T19:00:00+02:00')}
    ${url('/encatala/20261009/3/muntanyenc.html', 'Un muntanyenc segueix una ruta planificada amb IA', '2026-10-09T20:05:00+02:00', 'ca')}
    ${url('/deportes/20261009/4/partido.html', 'El Barça gana en Vigo', '2026-10-09T18:00:00+02:00')}
  </urlset>`;
  const entrades = parseFeed(xml);
  assert.equal(entrades.length, 4);
  assert.equal(entrades[0].url, 'https://www.diari.cat/vida/20261009/1/montanero-ruta-ia.html');
  assert.equal(entrades[2].llengua, 'ca');
  const { fonts } = validaFonts({ fonts: [{ id: 'diari-totes', nom: 'Diari', url: 'https://www.diari.cat/sitemap-news.xml', llengua: 'es', ambit: 'catala', mira: 'titol', salta: ['/encatala/'] }] });
  assert.deepEqual(fonts[0].salta, ['/encatala/']);
  const triats = seleccionaEntrades(entrades, fonts[0], { ara: ARA_PREMSA });
  assert.deepEqual(triats.map(p => p.titol), ['Un montañero sigue una ruta planificada con IA', 'Nvidia vuelve a tirar de la bolsa']);
  assert.equal(triats[0].llengua, 'es');
  // Un RSS normal no es confon amb un mapa de notícies.
  assert.equal(parseFeed(rssXml([{ titol: 'La IA', url: 'https://diari.cat/a', data: ARA_PREMSA.toUTCString() }])).length, 1);
});

test('premsa: el mateix article en català i en castellà surt una sola vegada, en català', async () => {
  const { fusiona, idPeca, clauArticle } = await import(premsa);
  const peca = (url, llengua, publicat, extra = {}) => ({ id: idPeca(url), mitja: 'El Periódico', font: llengua === 'ca' ? 'elperiodico' : 'elperiodico-totes', llengua, ambit: 'catala', titol: llengua === 'ca' ? 'La IA a l’escola' : 'La IA en la escuela', url, publicat, ...extra });
  const es = peca('https://www.elperiodico.com/es/sociedad/20261009/ia-escuela-135273957', 'es', '2026-10-09T18:00:00.000Z', { destacat: true, comentari: 'Una peça que val la pena per com explica el cas de les escoles.' });
  const ca = peca('https://www.elperiodico.cat/ca/societat/20261009/ia-escola-135273957', 'ca', '2026-10-09T19:00:00.000Z');
  assert.equal(clauArticle(es), clauArticle(ca));
  assert.equal(clauArticle({ mitja: 'La Vanguardia', url: 'https://www.lavanguardia.com/vida/20261013/11658113/montanero.html' }), '');
  for (const [a, b] of [[es, ca], [ca, es]]) {
    const r = fusiona([a], [b], { ara: ARA_PREMSA });
    assert.equal(r.length, 1);
    assert.equal(r[0].llengua, 'ca');
    assert.equal(r[0].url, ca.url);
    assert.equal(r[0].publicat, es.publicat);
    assert.equal(r[0].destacat, true);
  }
  // Dos articles diferents del mateix diari no es fusionen.
  const altre = peca('https://www.elperiodico.com/es/economia/20261009/ia-banca-135270001', 'es', '2026-10-09T17:00:00.000Z');
  assert.equal(fusiona([es], [ca, altre], { ara: ARA_PREMSA }).length, 2);
});

test('premsa: el mateix teletip a diversos diaris del grup surt una sola vegada (15.10.2026)', async () => {
  const { fusiona, idPeca } = await import(premsa);
  const titol = 'Más de 400 científicos de todo el mundo piden una regulación internacional de la IA';
  const peca = (mitja, url, publicat, extra = {}) => ({ id: idPeca(url), mitja, font: mitja.toLowerCase().replace(/[^a-z]/g, ''), llengua: 'es', ambit: 'catala', titol, url, publicat, ...extra });
  const inf = peca('Información', 'https://www.informacion.es/tecnologia/2026/10/14/cientificos-regulacion-ia-aaa.html', '2026-10-09T10:00:00.000Z');
  const lev = peca('Levante-EMV', 'https://www.levante-emv.com/tecnologia/2026/10/14/cientificos-regulacion-ia-bbb.html', '2026-10-09T10:05:00.000Z', { destacat: true, comentari: 'Un comentari de la sessió editorial que s’ha de conservar.' });
  const dm = peca('Diario de Mallorca', 'https://www.diariodemallorca.es/tecnologia/2026/10/14/cientificos-regulacion-ia-ccc.html', '2026-10-09T10:10:00.000Z');
  const r = fusiona([], [dm, lev, inf], { ara: ARA_PREMSA });
  assert.equal(r.length, 1, 'un sol teletip');
  assert.equal(r[0].mitja, 'Información', 'es queda el primer que es va publicar');
  assert.equal(r[0].destacat, true, 'el destacat de la sessió es conserva');
  // Titulars curts i genèrics no es fusionen entre diaris diferents.
  const curt1 = { ...peca('Información', 'https://www.informacion.es/x/ia-ddd.html', '2026-10-09T11:00:00.000Z'), titol: 'La IA a l’aula' };
  const curt2 = { ...peca('Levante-EMV', 'https://www.levante-emv.com/x/ia-eee.html', '2026-10-09T11:00:00.000Z'), titol: 'La IA a l’aula' };
  assert.equal(fusiona([], [curt1, curt2], { ara: ARA_PREMSA }).length, 2);
});

test('premsa: els titulars sense «IA» però amb noms inconfusibles també compten', async () => {
  const { parlaDIA } = await import(premsa);
  for (const t of ['Nvidia vuelve a tirar de la bolsa', 'DeepSeek presenta un nou model', 'Sam Altman visita Barcelona', 'El debat sobre la superintel·ligència']) assert.equal(parlaDIA(t), true, t);
});

test('premsa: els feeds en ISO-8859-1 (3CatInfo) es llegeixen sense «�»', async () => {
  const { descodificaFeed, fusiona } = await import(premsa);
  const titol = 'Orélien nega haver fet servir la IA en la seva novel·la, però admet plagis';
  const latin1 = Uint8Array.from(titol, c => c.charCodeAt(0));
  const xml = s => new TextEncoder().encode(`<?xml version="1.0" encoding="${s}"?><rss>`);
  const amb = (cap, cos) => { const b = new Uint8Array(cap.length + cos.length); b.set(cap); b.set(cos, cap.length); return b; };
  // Declarat a la capçalera HTTP, a la declaració XML, o enlloc.
  assert.equal(descodificaFeed(latin1, 'application/rss+xml; charset=ISO-8859-1'), titol);
  assert.ok(descodificaFeed(amb(xml('ISO-8859-1'), latin1), 'text/xml').endsWith(titol));
  assert.equal(descodificaFeed(latin1, ''), titol);
  // Diu UTF-8 però envia Latin-1.
  assert.equal(descodificaFeed(latin1, 'text/xml; charset=utf-8'), titol);
  // UTF-8 de debò, amb BOM i sense, no es toca.
  const utf8 = new TextEncoder().encode(titol);
  assert.equal(descodificaFeed(utf8, 'text/xml; charset=utf-8'), titol);
  assert.equal(descodificaFeed(amb(Uint8Array.of(0xef, 0xbb, 0xbf), utf8), 'text/xml; charset=ISO-8859-1'), '﻿'.slice(1) + titol);
  // Un titular ja desat amb «�» no es conserva.
  const vell = { id: 'aaaaaaaaaaaa', url: 'https://www.3cat.cat/a', titol: 'Or�lien nega', mitja: '3CatInfo', font: '3catinfo', publicat: ARA_PREMSA.toISOString() };
  assert.equal(fusiona([vell], [], { ara: ARA_PREMSA }).length, 0);
  assert.equal(fusiona([{ ...vell, titol: 'Orélien nega' }], [], { ara: ARA_PREMSA }).length, 1);
});

test('premsa: el text UTF-8 llegit com a Latin-1 («SeÃºl») es repara i el bo no es toca', async () => {
  const { reparaMojibake, netejaText, fusiona } = await import(premsa);
  assert.equal(reparaMojibake('tensiones con SeÃºl'), 'tensiones con Seúl');
  assert.equal(reparaMojibake('PerÃ² quÃ¨ fa la IA amb la novelÂ·la?'), 'Però què fa la IA amb la novel·la?');
  assert.equal(reparaMojibake('Lâ€™IA'), 'L’IA');
  assert.equal(netejaText('<![CDATA[El Govern i SeÃºl]]>'), 'El Govern i Seúl');
  // Text ben escrit, també en majúscules i amb cometes: idèntic.
  for (const bo of ['Seúl', '«PER QUÈ»', 'ESTÀ «ÀRIDA»', 'Ångström', 'L’IA — 5 €', 'Àustria i Âmbit']) {
    assert.equal(reparaMojibake(bo), bo);
  }
  const vell = { id: 'bbbbbbbbbbbb', url: 'https://www.elperiodico.com/a', titol: 'Tensiones con SeÃºl', mitja: 'El Periódico', font: 'elperiodico-totes', publicat: ARA_PREMSA.toISOString() };
  assert.equal(fusiona([vell], [], { ara: ARA_PREMSA })[0].titol, 'Tensiones con Seúl');
});

test('premsa: del RSS només entren les d’IA, recents i sense paràmetres de seguiment', async () => {
  const { parseFeed, seleccionaEntrades, netejaText } = await import(premsa);
  const xml = rssXml([
    { titol: 'La IA entra a les aules de Girona', url: 'https://www.diari.cat/societat/ia-aules.html?utm_source=rss&utm_medium=feed', data: 'Fri, 09 Oct 2026 19:00:00 +0200' },
    { titol: 'El temps: pluja a l&apos;Empordà', url: 'https://www.diari.cat/temps.html', data: 'Fri, 09 Oct 2026 19:00:00 +0200' },
    { titol: 'Una nova eina per als metges', url: 'https://www.diari.cat/salut/eina.html', data: 'Fri, 09 Oct 2026 18:00:00 +0200', entradeta: 'L’hospital fa servir un model de llenguatge per resumir històries clíniques' },
    { titol: 'La IA del 2025', url: 'https://www.diari.cat/vell.html', data: 'Mon, 01 Sep 2026 10:00:00 +0200' },
    // Regió7: l'hora local marcada com a UTC deixa la peça «al futur».
    { titol: 'ChatGPT al Bages', url: 'https://www.diari.cat/bages.html', data: 'Sat, 10 Oct 2026 17:50:00 +0000' }
  ]);
  const entrades = parseFeed(xml);
  assert.equal(entrades.length, 5);
  assert.equal(entrades[1].titol, "El temps: pluja a l'Empordà");
  assert.equal(netejaText("l&amp;apos;escola"), "l'escola");

  const titol = seleccionaEntrades(entrades, { id: 'diari', nom: 'Diari', llengua: 'ca', ambit: 'catala', mira: 'titol' }, { ara: ARA_PREMSA });
  assert.deepEqual(titol.map(p => p.url), ['https://www.diari.cat/societat/ia-aules.html', 'https://www.diari.cat/bages.html']);
  assert.equal(titol[0].publicat, '2026-10-09T17:00:00.000Z');
  assert.equal(titol[1].publicat, ARA_PREMSA.toISOString());
  assert.match(titol[0].id, /^[0-9a-f]{12}$/);
  assert.equal(titol[0].mitja, 'Diari');
  assert.equal('entradeta' in titol[0], false, 'mai no es desa el text de l’article');

  const ambEntradeta = seleccionaEntrades(entrades, { id: 'diari', nom: 'Diari', llengua: 'ca', ambit: 'catala', mira: 'titol+entradeta' }, { ara: ARA_PREMSA });
  assert.equal(ambEntradeta.length, 3);
});

test('premsa: la fusió conserva la primera data, els destacats i treu els duplicats del mateix diari', async () => {
  const { fusiona, aplicaDestacats, idPeca, lligaNoticies } = await import(premsa);
  const p = (url, titol, publicat, extra = {}) => ({ id: idPeca(url), mitja: 'Ara', font: 'ara', llengua: 'ca', ambit: 'catala', titol, url, publicat, ...extra });
  const existents = [
    p('https://www.ara.cat/a.html', 'La IA a la feina', '2026-10-09T10:00:00.000Z', { destacat: true, comentari: 'Un comentari de la sessió prou llarg.' }),
    p('https://www.ara.cat/vell.html', 'La IA fa un mes', '2026-09-01T10:00:00.000Z')
  ];
  const nous = [
    p('https://www.ara.cat/a.html', 'La IA a la feina (actualitzat)', '2026-10-09T21:00:00.000Z'),
    p('https://www.ara.cat/b.html', 'ChatGPT a l’escola', '2026-10-09T12:00:00.000Z'),
    p('https://www.ara.cat/tecnologia/b.html', 'ChatGPT a l’escola', '2026-10-09T12:30:00.000Z')
  ];
  const fusionats = fusiona(existents, nous, { ara: ARA_PREMSA });
  assert.deepEqual(fusionats.map(x => x.url), ['https://www.ara.cat/b.html', 'https://www.ara.cat/a.html']);
  const a = fusionats.find(x => x.url.endsWith('/a.html'));
  assert.equal(a.publicat, '2026-10-09T10:00:00.000Z');
  assert.equal(a.titol, 'La IA a la feina (actualitzat)');
  assert.equal(a.destacat, true);

  const { aplicats, rebutjats } = aplicaDestacats(fusionats, [
    { url: 'https://www.ara.cat/b.html?utm_source=x', comentari: 'Per què val la pena: explica bé el pla d’Educació.' },
    { url: 'https://www.ara.cat/no-hi-es.html', comentari: 'Aquesta peça no és a la llista recollida i no es pot destacar.' },
    { url: 'https://www.ara.cat/a.html', comentari: 'curt' }
  ]);
  assert.deepEqual(aplicats, ['https://www.ara.cat/b.html']);
  assert.equal(rebutjats.length, 2);
  assert.equal(fusionats[0].destacat, true);

  const n = lligaNoticies(fusionats, new Map([['https://www.ara.cat/b.html', { slug: 'chatgpt-escola', title: 'ChatGPT a l’escola catalana' }]]));
  assert.equal(n, 1);
  assert.equal(fusionats[0].noticia, 'chatgpt-escola');
});

test('premsa: la comanda desa la llista, no la reescriu si no ha canviat i no s’atura si un diari falla', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-premsa-'));
  const fixtures = join(root, 'fx');
  const publicDir = join(root, 'public');
  spawnSync('mkdir', ['-p', fixtures, join(publicDir, 'data')]);
  await writeFile(join(root, 'fonts.json'), JSON.stringify({
    fonts: [
      { id: 'ara', nom: 'Ara', url: 'https://www.ara.cat/rss/', llengua: 'ca', ambit: 'catala', mira: 'titol' },
      { id: 'mut', nom: 'Diari mut', url: 'https://example.com/rss', llengua: 'ca', ambit: 'catala', mira: 'titol' },
      { id: 'DOLENT', nom: 'Dolent', url: 'http://x', ambit: 'catala' }
    ],
    exclou: []
  }));
  const ahir = new Date(Date.now() - 86400000).toUTCString();
  await writeFile(join(fixtures, 'ara.xml'), rssXml([
    { titol: 'La IA i el català', url: 'https://www.ara.cat/ia-catala.html', data: ahir },
    { titol: 'Res a veure', url: 'https://www.ara.cat/res.html', data: ahir }
  ]));
  await writeFile(join(publicDir, 'data', 'archive.json'), JSON.stringify([{ slug: 'el-catala-i-la-ia', title: 'El català i la IA', sourceUrl: 'https://www.ara.cat/ia-catala.html' }]));
  await writeFile(join(root, 'destacats.json'), JSON.stringify([{ url: 'https://www.ara.cat/ia-catala.html', comentari: 'Una bona síntesi de com els models aprenen català.' }]));
  const sortida = join(publicDir, 'data', 'premsa.json');
  const args = ['--fonts', join(root, 'fonts.json'), '--sortida', sortida, '--destacats', join(root, 'destacats.json'), '--public-dir', publicDir, '--fixtures', fixtures];
  const primera = spawnSync(process.execPath, [premsa, ...args], { cwd: root, encoding: 'utf8' });
  assert.equal(primera.status, 0, primera.stderr);
  const dades = JSON.parse(await readFile(sortida, 'utf8'));
  assert.equal(dades.articles.length, 1);
  assert.equal(dades.articles[0].titol, 'La IA i el català');
  assert.equal(dades.articles[0].destacat, true);
  assert.equal(dades.articles[0].noticia, 'el-catala-i-la-ia');
  assert.match(primera.stderr, /Diari mut \(mut\): RSS no llegit/);
  assert.match(primera.stderr, /font invàlida/);

  const abans = await readFile(sortida, 'utf8');
  const segona = spawnSync(process.execPath, [premsa, ...args], { cwd: root, encoding: 'utf8' });
  assert.equal(segona.status, 0, segona.stderr);
  assert.match(segona.stdout, /Cap canvi/);
  assert.equal(await readFile(sortida, 'utf8'), abans);

  const candidats = spawnSync(process.execPath, [premsa, '--candidats', '--sortida', sortida], { cwd: root, encoding: 'utf8' });
  assert.equal(candidats.status, 0, candidats.stderr);
  assert.match(candidats.stdout, /Ara \| La IA i el català \| https:\/\/www\.ara\.cat\/ia-catala\.html {2}\[ja destacada\]/);
});

test('premsa: icones dels diaris — nom curt, fitxers acceptats i ruta local a cada peça', async () => {
  const { slugMitja, iconaAcceptable, posaIcones } = await import(premsa);
  assert.equal(slugMitja('El Periódico'), 'el-periodico');
  assert.equal(slugMitja("Diari d'Andorra"), 'diari-d-andorra');
  assert.equal(slugMitja('À Punt'), 'a-punt');
  assert.equal(slugMitja('elDiario.es'), 'eldiario-es');
  const png = new Uint8Array(400);
  assert.equal(iconaAcceptable('image/png', png, 'https://x.cat/i.png'), 'png');
  assert.equal(iconaAcceptable('application/octet-stream', png, 'https://x.cat/favicon.ico'), 'ico');
  assert.equal(iconaAcceptable('text/html', png, 'https://x.cat/i.png'), null, 'una pàgina HTML no és una icona');
  assert.equal(iconaAcceptable('image/png', new Uint8Array(300 * 1024), 'https://x.cat/i.png'), null, 'massa gran');
  const svgBo = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#c00"/></svg>' + ' '.repeat(40));
  const svgDolent = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>' + ' '.repeat(40));
  assert.equal(iconaAcceptable('image/svg+xml', svgBo, 'https://x.cat/i.svg'), 'svg');
  assert.equal(iconaAcceptable('image/svg+xml', svgDolent, 'https://x.cat/i.svg'), null, 'un SVG amb codi no entra mai');
  const { netejaSvg } = await import(premsa);
  const fosc = '<svg><style>.logo { fill: #002D53; } @media (prefers-color-scheme: dark) { .logo { fill: #fff; } }</style><path class="logo"/></svg>';
  assert.ok(!/prefers-color-scheme|#fff/.test(netejaSvg(fosc)), 'la icona no es torna blanca en mode fosc');
  assert.match(netejaSvg(fosc), /fill: #002D53/);
  const peces = posaIcones([{ mitja: 'Ara' }, { mitja: 'Diari mut', icona: '/assets/premsa/vella.png' }], new Map([['ara', '/assets/premsa/ara.svg']]));
  assert.equal(peces[0].icona, '/assets/premsa/ara.svg');
  assert.equal(peces[1].icona, undefined, 'sense fitxer, la peça no porta icona');

  // La comanda posa la icona local a les peces del diari que en té (en mode fixtures no baixa res).
  const root = await mkdtemp(join(tmpdir(), 'ia-premsa-icones-'));
  const fixtures = join(root, 'fx');
  const publicDir = join(root, 'public');
  spawnSync('mkdir', ['-p', fixtures, join(publicDir, 'data'), join(publicDir, 'assets', 'premsa')]);
  await writeFile(join(publicDir, 'assets', 'premsa', 'ara.svg'), svgBo);
  await writeFile(join(root, 'fonts.json'), JSON.stringify({ fonts: [
    { id: 'ara', nom: 'Ara', url: 'https://www.ara.cat/rss/', llengua: 'ca', ambit: 'catala', mira: 'titol', icona: 'https://www.ara.cat/icona.svg' },
    { id: 'vilaweb', nom: 'VilaWeb', url: 'https://www.vilaweb.cat/feed/', llengua: 'ca', ambit: 'catala', mira: 'titol' }
  ], exclou: [] }));
  const ahir = new Date(Date.now() - 86400000).toUTCString();
  await writeFile(join(fixtures, 'ara.xml'), rssXml([{ titol: 'La IA i el català', url: 'https://www.ara.cat/ia.html', data: ahir }]));
  await writeFile(join(fixtures, 'vilaweb.xml'), rssXml([{ titol: 'Un xatbot de la IA a l’escola', url: 'https://www.vilaweb.cat/ia.html', data: ahir }]));
  const sortida = join(publicDir, 'data', 'premsa.json');
  const r = spawnSync(process.execPath, [premsa, '--fonts', join(root, 'fonts.json'), '--sortida', sortida, '--destacats', join(root, 'cap.json'), '--public-dir', publicDir, '--fixtures', fixtures], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const dades = JSON.parse(await readFile(sortida, 'utf8'));
  assert.equal(dades.articles.find(p => p.mitja === 'Ara').icona, '/assets/premsa/ara.svg');
  assert.equal(dades.articles.find(p => p.mitja === 'VilaWeb').icona, undefined);
});

// --- Cartells originals de l'agenda (11.10.2026) ------------------------------

const cartellsScript = resolve(import.meta.dirname, '..', 'scripts', 'recull-cartells.mjs');

// Capçalera mínima d'un JPEG (SOI + APP0 + SOF0) amb les mides que vulguem.
function jpegFals(amplada, alcada) {
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, alcada >> 8, alcada & 255, amplada >> 8, amplada & 255, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xd9]);
}

test('cartells: la clau de l’acte és la mateixa al script i a public/cartell.js', async () => {
  const { clauActe } = await import(cartellsScript);
  const font = await readFile(resolve(import.meta.dirname, '..', '..', 'public', 'cartell.js'), 'utf8');
  const m = font.match(/const clauActe = (a => `[\s\S]*?`);/);
  assert.ok(m, 'clauActe no trobada a cartell.js');
  const delNavegador = (0, eval)(m[1]);
  for (const acte of [
    { inici: '2026-11-07', titol: 'UAB THE HACK! 2026' },
    { inici: '2026-10-15', titol: "17a Jornada d'Orientació Professional a les Terres de Lleida: IA en temps d'orientació" },
    { inici: '2026-10-21', titol: 'Barcelona | Workshop (Women in Tech)' },
    { inici: '2026-10-30', titol: 'Intel·ligència artificial: ètica, dret i ciència — València' }
  ]) assert.equal(delNavegador(acte), clauActe(acte), acte.titol);
  assert.equal(clauActe({ inici: '2026-11-07', titol: 'UAB THE HACK! 2026' }), '2026-11-07-uab-the-hack-2026');
});

test('cartells: es llegeix la imatge per compartir de la web, amb preferència i adreces relatives', async () => {
  const { extreuImatge } = await import(cartellsScript);
  const base = 'https://acte.example/2026/';
  assert.equal(extreuImatge('<meta name="twitter:image" content="https://a.example/t.jpg"><meta content="/img/og.png?a=1&amp;b=2" property="og:image">', base), 'https://acte.example/img/og.png?a=1&b=2');
  assert.equal(extreuImatge("<meta property='og:image:secure_url' content='https://s.example/x.webp'><meta property=og:image content=https://o.example/y.jpg>", base), 'https://s.example/x.webp');
  assert.equal(extreuImatge('<link rel="image_src" href="cartell.jpg">', base), 'https://acte.example/2026/cartell.jpg');
  assert.equal(extreuImatge('<meta property="og:image" content="http://insegur.example/a.jpg">', base), null, 'sense https no');
  assert.equal(extreuImatge('<title>res</title>', base), null);
});

test('cartells: es llegeixen les mides i es descarten logos i bandes estranyes', async () => {
  const { mides, acceptable } = await import(cartellsScript);
  assert.deepEqual(mides(jpegFals(1080, 1350)), { format: 'jpeg', amplada: 1080, alcada: 1350 });
  const png = new Uint8Array(32);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 4, 176, 0, 0, 2, 118]);
  assert.deepEqual(mides(png), { format: 'png', amplada: 1200, alcada: 630 });
  assert.equal(mides(new TextEncoder().encode('<svg></svg>')), null);
  assert.equal(acceptable({ format: 'jpeg', amplada: 1200, alcada: 630 }), null);
  assert.equal(acceptable({ format: 'jpeg', amplada: 1080, alcada: 1528 }), null, 'un cartell A vertical sí');
  assert.match(acceptable({ format: 'png', amplada: 256, alcada: 256 }), /massa petita/);
  assert.match(acceptable({ format: 'png', amplada: 2000, alcada: 400 }), /proporció/);
});

test('cartells: només els actes grans dels propers 60 dies que no tenen ja imatge', async () => {
  const { candidats } = await import(cartellsScript);
  const actes = [
    { titol: 'Lluny', tipus: 'congrés', inici: '2027-01-20', url: 'https://a.example/' },
    { titol: 'Trobada', tipus: 'trobada', inici: '2026-10-13', url: 'https://b.example/' },
    { titol: 'Trobada destacada', tipus: 'trobada', destacat: true, inici: '2026-10-14', url: 'https://c.example/' },
    { titol: 'Ja passat', tipus: 'congrés', inici: '2026-10-01', fi: '2026-10-02', url: 'https://d.example/' },
    { titol: 'En marxa', tipus: 'fira', inici: '2026-10-10', fi: '2026-10-12', url: 'https://e.example/' },
    { titol: 'Amb imatge pròpia', tipus: 'congrés', inici: '2026-10-20', url: 'https://f.example/', cartell: '/assets/x.jpg' },
    { titol: 'Sense cartell', tipus: 'congrés', inici: '2026-10-20', url: 'https://g.example/', cartell: false },
    { titol: 'Sense web', tipus: 'hackató', inici: '2026-10-25' },
    { titol: 'Amb font', tipus: 'hackató', inici: '2026-10-25', cartell_font: 'https://h.example/c.jpg' }
  ];
  assert.deepEqual(candidats(actes, '2026-10-11').map(a => a.titol), ['En marxa', 'Trobada destacada', 'Amb font']);
});

test('cartells: la comanda desa la imatge, no reintenta un error de seguida i retira el que ja no toca', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-cartells-'));
  const fx = join(root, 'fx');
  const publicDir = join(root, 'public');
  spawnSync('mkdir', ['-p', fx, join(publicDir, 'data')]);
  const agendaPath = join(publicDir, 'data', 'agenda.json');
  const sortida = join(publicDir, 'data', 'cartells.json');
  const ok = { titol: 'Shift AI Europe', organitza: 'Shift AI Events', tipus: 'congrés', inici: '2026-10-13', fi: '2026-10-14', url: 'https://europe.shiftai.events/' };
  const ko = { titol: 'Web sense imatge', tipus: 'jornada', inici: '2026-10-15', url: 'https://ko.example/' };
  await writeFile(agendaPath, JSON.stringify({ actes: [ok, ko] }));
  await writeFile(join(fx, '2026-10-13-shift-ai-europe.html'), '<meta property="og:image" content="/og.jpg">');
  await writeFile(join(fx, '2026-10-13-shift-ai-europe.img'), jpegFals(1200, 630));
  await writeFile(join(fx, '2026-10-15-web-sense-imatge.html'), '<title>res</title>');
  const corre = avui => spawnSync(process.execPath, [cartellsScript, '--agenda', agendaPath, '--sortida', sortida, '--public-dir', publicDir, '--fixtures', fx, '--avui', avui], { cwd: root, encoding: 'utf8' });

  let r = corre('2026-10-11');
  assert.equal(r.status, 0, r.stderr);
  let dades = JSON.parse(await readFile(sortida, 'utf8')).cartells;
  assert.equal(dades['2026-10-13-shift-ai-europe'].imatge, '/assets/cartells/2026-10-13-shift-ai-europe.jpg');
  assert.equal(dades['2026-10-13-shift-ai-europe'].font, 'https://europe.shiftai.events/og.jpg');
  assert.equal(dades['2026-10-13-shift-ai-europe'].amplada, 1200);
  assert.match(dades['2026-10-15-web-sense-imatge'].error, /og:image/);
  await readFile(join(publicDir, 'assets', 'cartells', '2026-10-13-shift-ai-europe.jpg'));

  // L'endemà no es torna a baixar res ni es reescriu el fitxer.
  const abans = await readFile(sortida, 'utf8');
  r = corre('2026-10-12');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /cap canvi/);
  assert.equal(await readFile(sortida, 'utf8'), abans);

  // Si l'organitzador ho demana ("cartell": false), la imatge surt del repositori.
  await writeFile(agendaPath, JSON.stringify({ actes: [{ ...ok, cartell: false }, ko] }));
  r = corre('2026-10-12');
  assert.equal(r.status, 0, r.stderr);
  dades = JSON.parse(await readFile(sortida, 'utf8')).cartells;
  assert.equal(dades['2026-10-13-shift-ai-europe'], undefined);
  await assert.rejects(readFile(join(publicDir, 'assets', 'cartells', '2026-10-13-shift-ai-europe.jpg')));
});

test('Veus de CIVICAi: mai a la tribuna vigent, arxiu per data i àudio de la darrera veu (14.10.2026)', () => {
  const arrel = resolve(import.meta.dirname, '..', '..');
  const valida = spawnSync(process.execPath, [join(arrel, 'scripts', 'valida-series.mjs')], { encoding: 'utf8' });
  assert.equal(valida.status, 0, valida.stderr);
  // La portada tria la veu més recent per data, encara que l'arxiu no vingui ordenat.
  const app = readFileSync(join(arrel, 'public', 'app.js'), 'utf8');
  // 15.10.2026: dues places (columna d'en Sanromà + la peça més recent d'un altre membre), ordenades per data.
  assert.match(app, /t\.serie === 'veus-de-civicai'\)\s*\.sort\(/);
  assert.match(app, /const esColumna = \(t\) => \/sanrom\/i/);
  assert.match(app, /!esColumna\(t\) && diesDes\(t\.date\) <= VEUS_DIES_MAX/);
  assert.ok(!/veu convidada/i.test(app), 'mai «veu convidada»: tots són de CIVICAi');
  // genera_audio.py fa l'àudio de la darrera veu de l'arxiu.
  const py = spawnSync('python3', ['-c', [
    'import importlib.util, json, sys, tempfile, pathlib',
    `spec = importlib.util.spec_from_file_location("g", ${JSON.stringify(join(arrel, 'automation', 'scripts', 'genera_audio.py'))})`,
    'g = importlib.util.module_from_spec(spec); spec.loader.exec_module(g)',
    'd = pathlib.Path(tempfile.mkdtemp()) / "a.js"',
    'd.write_text("// cap\\nwindow.IA_TRIBUNA_ARXIU = " + json.dumps([{"date":"12.10.2026","title":"T"},{"date":"08.10.2026","title":"V1","serie":"veus-de-civicai"},{"date":"14.10.2026","title":"V2","serie":"veus-de-civicai"}]) + ";\\n", encoding="utf-8")',
    'print(g.darrera_veu_civicai(d).get("title"))',
  ].join('\n')], { encoding: 'utf8' });
  assert.equal(py.status, 0, py.stderr);
  assert.equal(py.stdout.trim(), 'V2');
});

test('Veus de CIVICAi: també els estudis dels membres, a la portada i en àudio (16.10.2026)', () => {
  const arrel = resolve(import.meta.dirname, '..', '..');
  const app = readFileSync(join(arrel, 'public', 'app.js'), 'utf8');
  // La banda llegeix també estudis-arxiu.js i calcula l'adreça amb el tipus de cada peça.
  assert.match(app, /loadScript\('\.\/estudis-arxiu\.js'\)/);
  assert.match(app, /origen\.set\(t, \{ tipus: 'estudis', llista: llistaEstudis \}\)/);
  assert.match(app, /window\.IAPeces\.cami\(lloc\.tipus, peca, lloc\.llista\)/);
  assert.match(app, /peca\.excerpt \|\| peca\.abstract/);
  // genera_audio.py fa l'àudio del darrer estudi de CIVICAi de estudis-arxiu.js.
  const py = spawnSync('python3', ['-c', [
    'import importlib.util, json, sys, tempfile, pathlib',
    `spec = importlib.util.spec_from_file_location("g", ${JSON.stringify(join(arrel, 'automation', 'scripts', 'genera_audio.py'))})`,
    'g = importlib.util.module_from_spec(spec); spec.loader.exec_module(g)',
    'd = pathlib.Path(tempfile.mkdtemp()) / "e.js"',
    'd.write_text("/* arxiu */\\nwindow.IA_ESTUDIS_ARXIU = " + json.dumps([{"date":"20.10.2026","title":"E0"},{"date":"18.10.2026","title":"E1","serie":"veus-de-civicai"},{"date":"03.10.2026","title":"E2","serie":"veus-de-civicai"}]) + ";\\n", encoding="utf-8")',
    'print(g.darrer_estudi_civicai(d).get("title"))',
  ].join('\n')], { encoding: 'utf8' });
  assert.equal(py.status, 0, py.stderr);
  assert.equal(py.stdout.trim(), 'E1');
});

test('Veus de CIVICAi: un MP3 per peça amb l\'autor al nom des del 18.10.2026 (17.10.2026)', async () => {
  const arrel = resolve(import.meta.dirname, '..', '..');
  const py = spawnSync('python3', ['-c', [
    'import importlib.util',
    `spec = importlib.util.spec_from_file_location("g", ${JSON.stringify(join(arrel, 'automation', 'scripts', 'genera_audio.py'))})`,
    'g = importlib.util.module_from_spec(spec); spec.loader.exec_module(g)',
    'print(g.nom_audio_civicai({"date": "22.10.2026", "author": "Manel Sanromà"}, False))',
    'print(g.nom_audio_civicai({"date": "22.10.2026", "author": "Miquel Àngel Prats"}, False))',
    'print(g.nom_audio_civicai({"date": "2026-10-18", "author": "Ismael Peña-López"}, True))',
    'print(g.nom_audio_civicai({"date": "14.10.2026", "author": "Àlex Arenas"}, False))',
    'print(g.nom_audio_civicai({"date": "16.10.2026", "author": "X"}, True))',
    'print(g.slug_text("Ramon Llull i l·lusió ÀÉÏÒÚ Ç Ñ"))',
  ].join('\n')], { encoding: 'utf8' });
  assert.equal(py.status, 0, py.stderr);
  const linies = py.stdout.trim().split('\n');
  // El mateix dijous, la columna d'en Sanromà i una altra veu tenen noms diferents.
  assert.deepEqual(linies.slice(0, 5), [
    'civicai-2026-10-22-manel-sanroma',
    'civicai-2026-10-22-miquel-angel-prats',
    'civicai-estudi-2026-10-18-ismael-pena-lopez',
    'tribuna-2026-10-14',
    'estudi-2026-10-16',
  ]);
  // El slug de Python ha de ser idèntic al de peces.js (i, per tant, al d'inc/peces.php).
  const vm = await import('node:vm');
  const ctx = { window: {}, document: { querySelector: () => null, head: { appendChild() {} }, createElement: () => ({}) } };
  vm.runInNewContext(readFileSync(join(arrel, 'public', 'peces.js'), 'utf8'), ctx);
  assert.equal(linies[5], ctx.window.IAPeces.slug('Ramon Llull i l·lusió ÀÉÏÒÚ Ç Ñ'));
  // Les pàgines i el pòdcast fan servir la mateixa regla i la mateixa data de tall.
  const tribuna = readFileSync(join(arrel, 'public', 'tribuna.html'), 'utf8');
  assert.match(tribuna, /iso >= '2026-10-18' && window\.IAPeces\)\s*\? 'civicai-' \+ iso \+ '-' \+ window\.IAPeces\.slug\(t\.author/);
  const estudi = readFileSync(join(arrel, 'public', 'estudi.html'), 'utf8');
  assert.match(estudi, /'civicai-estudi-' \+ isoEstudi \+ '-' \+ window\.IAPeces\.slug\(e\.author/);
  const podcast = readFileSync(join(arrel, 'public', 'podcast.php'), 'utf8');
  assert.match(podcast, /=== 'veus-de-civicai' && \$peca\['dataIso'\] >= '2026-10-18'/);
  assert.match(podcast, /iacat_slug\(\(string\) \(\$peca\['item'\]\['author'\]/);
});

test('Veus de l\'administració: un MP3 per peça amb l\'autor al nom des del 22.10.2026 (11.11.2026)', async () => {
  const arrel = resolve(import.meta.dirname, '..', '..');
  const py = spawnSync('python3', ['-c', [
    'import importlib.util',
    `spec = importlib.util.spec_from_file_location("g", ${JSON.stringify(join(arrel, 'automation', 'scripts', 'genera_audio.py'))})`,
    'g = importlib.util.module_from_spec(spec); spec.loader.exec_module(g)',
    'print(g.nom_audio_serie({"date": "10.11.2026", "author": "Iolanda M. Aguilar Juncosa"}, True, "veus-de-l-administracio"))',
    'print(g.nom_audio_serie({"date": "22.10.2026", "author": "Anna Pla"}, False, "veus-de-l-administracio"))',
    'print(g.nom_audio_serie({"date": "07.10.2026", "author": "Josep Maria Flores Juanpere"}, True, "veus-de-l-administracio"))',
    'import re; print(bool(re.fullmatch(g.PATRO_AUDIO_PECA, "admin-estudi-2026-11-10-iolanda-m-aguilar-juncosa")))',
    // L'arxiu real d'estudis: la peça d'Aguilar ha d'entrar a la passada d'àudio.
    `print(len(g.peces_serie(g.Path(${JSON.stringify(join(arrel, 'public', 'estudis-arxiu.js'))}), "IA_ESTUDIS_ARXIU", "veus-de-l-administracio")) > 0)`,
  ].join('\n')], { encoding: 'utf8' });
  assert.equal(py.status, 0, py.stderr);
  assert.deepEqual(py.stdout.trim().split('\n'), [
    'admin-estudi-2026-11-10-iolanda-m-aguilar-juncosa',
    'admin-2026-10-22-anna-pla',
    'estudi-2026-10-07',
    'True',
    'True',
  ]);
  // Les pàgines i el pòdcast fan servir la mateixa regla i la mateixa data de tall.
  const tribuna = readFileSync(join(arrel, 'public', 'tribuna.html'), 'utf8');
  assert.match(tribuna, /t\.serie === 'veus-de-l-administracio' && iso >= '2026-10-22' && window\.IAPeces\)\s*\? 'admin-' \+ iso \+ '-' \+ window\.IAPeces\.slug\(t\.author/);
  const estudi = readFileSync(join(arrel, 'public', 'estudi.html'), 'utf8');
  assert.match(estudi, /e\.serie === 'veus-de-l-administracio' && isoEstudi >= '2026-10-22' && window\.IAPeces\)\s*\? 'admin-estudi-' \+ isoEstudi \+ '-' \+ window\.IAPeces\.slug\(e\.author/);
  const podcast = readFileSync(join(arrel, 'public', 'podcast.php'), 'utf8');
  assert.match(podcast, /=== 'veus-de-l-administracio' && \$peca\['dataIso'\] >= '2026-10-22'/);
  assert.match(podcast, /'admin-estudi-' : 'admin-'/);
});

test('Converses: banda pròpia sota la tribuna, àudio propi i fora de la tribuna vigent (22.11.2026)', async () => {
  const arrel = resolve(import.meta.dirname, '..', '..');
  const py = spawnSync('python3', ['-c', [
    'import importlib.util, re',
    `spec = importlib.util.spec_from_file_location("g", ${JSON.stringify(join(arrel, 'automation', 'scripts', 'genera_audio.py'))})`,
    'g = importlib.util.module_from_spec(spec); spec.loader.exec_module(g)',
    'print(g.nom_audio_serie({"date": "24.11.2026", "author": "Joan Mas Ferrà"}, False, "converses"))',
    'print(bool(re.fullmatch(g.PATRO_AUDIO_PECA, "conversa-2026-11-24-joan-mas-ferra")))',
  ].join('\n')], { encoding: 'utf8' });
  assert.equal(py.status, 0, py.stderr);
  assert.deepEqual(py.stdout.trim().split('\n'), ['conversa-2026-11-24-joan-mas-ferra', 'True']);
  const llegeix = (...c) => readFileSync(join(arrel, 'public', ...c), 'utf8');
  assert.match(llegeix('tribuna.html'), /t\.serie === 'converses' && window\.IAPeces\)\s*\? 'conversa-' \+ iso \+ '-' \+ window\.IAPeces\.slug\(t\.author/);
  assert.match(llegeix('podcast.php'), /=== 'converses'\) \{[\s\S]*?\$nom = 'conversa-' \. \$peca\['dataIso'\]/);
  // La banda: just després de #tribuna, amb el seu CSS, i la tribuna no hi agafa mai una conversa.
  const index = llegeix('index.html');
  assert.ok(index.indexOf('id="converses"') > index.indexOf('id="tribuna"'));
  assert.ok(index.indexOf('id="converses"') < index.indexOf('id="seccions"'));
  assert.match(index, /converses\.css\?v=/);
  const app = llegeix('app.js');
  assert.match(app, /!esAdministracio\(p\) && !esConversa\(p\)/);
  assert.match(app, /const CONVERSES_DIES_MAX = 30;/);
  // «Les seccions» aplica la mateixa regla (no la repeteix i la compta com a convidat).
  const seccions = llegeix('seccions-portada.php');
  assert.match(seccions, /\['veus-de-civicai', 'veus-de-l-administracio', 'converses'\]/);
  assert.match(seccions, /'converses' => \[static fn/);
  assert.match(seccions, /\['', 'converses', 'veus-de-l-acia'\]/);
  // Sèrie, pàgina i ruta.
  assert.match(llegeix('series.js'), /"converses": \{\s*"nom": "Converses",\s*"cami": "\/converses"/);
  assert.match(llegeix('.htaccess'), /RewriteRule \^converses\/\?\$ converses\.php/);
  assert.match(llegeix('converses.php'), /const SERIE_CLAU = 'converses';/);
});

test('cartell: si el dia més proper té dos actes grans, surten tots dos en carrusel (17.10.2026)', async () => {
  const vm = await import('node:vm');
  const src = await readFile(resolve(import.meta.dirname, '..', '..', 'public', 'cartell.js'), 'utf8');
  const agenda = { actes: [
    { inici: '2026-10-19', tipus: 'jornada', titol: 'Acte A' },
    { inici: '2026-10-19', tipus: 'webinar', titol: 'Webinar petit' },
    { inici: '2026-10-19', tipus: 'jornada', titol: 'Acte B' },
    { inici: '2026-10-20', fi: '2026-10-22', tipus: 'congrés', titol: 'Congrés C' }
  ] };
  const banda = { hidden: true, innerHTML: '', querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  const Real = Date;
  class Avui extends Real { constructor(...a) { super(...(a.length ? a : ['2026-10-17T10:00:00Z'])); } }
  vm.runInNewContext(src, {
    document: { getElementById: () => banda, addEventListener() {} },
    window: { fetch: true, addEventListener() {}, matchMedia: () => ({ matches: true }) },
    fetch: u => Promise.resolve({ ok: true, json: () => Promise.resolve(u.includes('agenda') ? agenda : { cartells: {} }) }),
    Date: Avui, Intl, getComputedStyle: () => ({ gridTemplateColumns: '1fr' }), setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}
  });
  await new Promise(r => setTimeout(r, 20));
  const titols = [...banda.innerHTML.matchAll(/class="cartell-poster__titol">([^<]+)/g)].map(m => m[1]);
  assert.deepEqual(titols, ['Acte A', 'Acte B']);
  assert.match(banda.innerHTML, /cartell-escena--carrusel/);
  assert.match(banda.innerHTML, /<strong>Congrés C<\/strong>/);
});

test('cartells: amb "cartell_logo" s\'accepta el logo petit, sense no (17.10.2026)', async () => {
  const { acceptable } = await import(cartellsScript);
  const logo = { format: 'png', amplada: 399, alcada: 204 };
  assert.match(acceptable(logo), /massa petita/);
  assert.equal(acceptable(logo, { logo: true }), null);
  assert.match(acceptable({ format: 'png', amplada: 100, alcada: 60 }, { logo: true }), /massa petita/);
});

test('retira: treu una notícia de tots els fitxers generats i la repesca no la torna a publicar (17.10.2026)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-retira-'));
  const input = join(root, 'lot.json');
  const items = Array.from({ length: 5 }, (_, index) => story(index + 1));
  items[1].title = 'Un assistent de Barcelona per detectar estafes';
  items[1].seccio = 'catalunya';
  await writeFile(input, JSON.stringify(items), 'utf8');
  const date = '2026-10-17';
  const base = ['--public-dir', root, '--state-dir', join(root, 'state')];
  assert.equal(run(['ingest-news', '--input', input, '--date', date, ...base], root).status, 0);
  const radarAbans = parseAssignment(await readFile(join(root, 'radar.js'), 'utf8'));
  assert.ok(radarAbans.some(signal => signal.title === items[1].title));

  const retira = run(['retira', '--slug', 'noticia-de-prova-2', '--motiu', 'prova', ...base], root);
  assert.equal(retira.status, 0, retira.stderr);
  const news = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.equal(news.length, 4);
  assert.ok(!news.some(item => item.slug === 'noticia-de-prova-2'));
  const radar = parseAssignment(await readFile(join(root, 'radar.js'), 'utf8'));
  assert.ok(!radar.some(signal => signal.title === items[1].title));
  for (const file of ['data/articles.json', 'data/archive.json', 'content/latest.json', 'data/newsletter.json']) {
    assert.ok(!(await readFile(join(root, file), 'utf8')).includes(items[1].title), file);
  }

  // La repesca veu el lot com a publicat i, si es torna a ingerir, no reapareix.
  const pending = run(['pending', '--what', 'news', '--input', input, ...base], root);
  assert.equal(pending.stdout.trim(), 'no');
  assert.equal(run(['ingest-news', '--input', input, '--date', date, ...base], root).status, 0);
  const despres = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.ok(!despres.some(item => item.slug === 'noticia-de-prova-2'));
  assert.ok(!parseAssignment(await readFile(join(root, 'radar.js'), 'utf8')).some(signal => signal.title === items[1].title));

  assert.notEqual(run(['retira', '--slug', 'no-existeix', ...base], root).status, 0);
});

test('la categoria territorial distingeix Catalunya, la Comunitat Valenciana, les Illes Balears i Andorra', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-territori-'));
  const input = join(root, 'batch.json');
  const items = Array.from({ length: 7 }, (_, index) => story(index + 1));
  // Cas real del 18.10.2026: va sortir com a CATALUNYA.
  Object.assign(items[0], { category: 'CATALUNYA', title: 'Altea fa parlar amb IA el seu guerrer ibèric d\'Altea la Vella i en presenta el projecte europeu a Molfetta', excerpt: 'Un projecte Erasmus+ a la Marina Baixa.', body: 'A la Comunitat Valenciana, el patrimoni arqueològic…' });
  Object.assign(items[1], { category: 'CATALUNYA', title: 'La UIB presenta un model d\'IA per a la Serra de Tramuntana', excerpt: 'El Govern balear hi col·labora a Mallorca.' });
  Object.assign(items[2], { category: 'MALLORCA', title: 'Un projecte d\'IA a Menorca', excerpt: 'Ho impulsa el Consell.' });
  Object.assign(items[3], { category: 'CATALUNYA', title: 'Andorra aprova una llei d\'intel·ligència artificial', excerpt: 'El Consell General la vota per unanimitat.' });
  // Catalana que diu «en català»: continua sent CATALUNYA.
  Object.assign(items[4], { category: 'CATALUNYA', title: 'El Govern vol que la IA aprengui en català', excerpt: 'Ho diu el secretari de Telecomunicacions.', body: 'A Barcelona, el secretari…' });
  // Una notícia valenciana amb categoria temàtica no es toca.
  Object.assign(items[5], { category: 'CIÈNCIA', title: 'La Universitat de València publica un model d\'IA', excerpt: 'Recerca a València.' });
  // El lot ja ho havia escrit bé: es respecta, i «País Valencià» passa a «Comunitat Valenciana».
  Object.assign(items[6], { category: 'País Valencià', title: 'Un ajuntament estrena un assistent d\'IA', excerpt: 'Atén els veïns per WhatsApp.', body: 'El servei municipal…' });
  await writeFile(input, JSON.stringify(items), 'utf8');
  const result = run(['ingest-news', '--input', input, '--date', '2026-10-18', '--public-dir', root, '--state-dir', join(root, 'state')], root);
  assert.equal(result.status, 0, result.stderr);
  const news = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  const categoria = slug => news.find(item => item.slug === slug).category;
  assert.equal(categoria('noticia-de-prova-1'), 'COMUNITAT VALENCIANA');
  assert.equal(categoria('noticia-de-prova-2'), 'ILLES BALEARS');
  assert.equal(categoria('noticia-de-prova-3'), 'ILLES BALEARS');
  assert.equal(categoria('noticia-de-prova-4'), 'ANDORRA');
  assert.equal(categoria('noticia-de-prova-5'), 'CATALUNYA');
  assert.equal(categoria('noticia-de-prova-6'), 'CIÈNCIA');
  assert.equal(categoria('noticia-de-prova-7'), 'COMUNITAT VALENCIANA');
});

test('recategoritza corregeix l\'edició publicada i l\'hemeroteca sense lot nou', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-recat-'));
  const stateDir = join(root, 'state');
  const items = Array.from({ length: 5 }, (_, index) => story(index + 1));
  Object.assign(items[0], { category: 'CATALUNYA', title: 'Altea fa parlar amb IA el seu guerrer ibèric', excerpt: 'Projecte a la Marina Baixa.' });
  // Estat escrit com abans del canvi (sense passar per la validació nova).
  await mkdir(join(root, 'data'), { recursive: true });
  await mkdir(stateDir, { recursive: true });
  await writeFile(join(stateDir, 'news-state.json'), JSON.stringify({ editionDate: '2026-10-18', batches: 1, items }), 'utf8');
  await writeFile(join(stateDir, 'archive.json'), JSON.stringify({ items }), 'utf8');
  await writeFile(join(root, 'data', 'archive.json'), JSON.stringify(items), 'utf8');
  await writeFile(join(root, 'data', 'arxiu.json'), JSON.stringify({ editions: [{ date: '17.10.2026', items }] }), 'utf8');
  await writeFile(join(root, 'news.js'), `window.IA_NEWS = ${JSON.stringify(items)};\n`, 'utf8');
  const base = ['--public-dir', root, '--state-dir', stateDir];
  const result = run(['recategoritza', ...base], root);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /CATALUNYA → COMUNITAT VALENCIANA/);
  const news = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.equal(news[0].category, 'COMUNITAT VALENCIANA');
  assert.equal(news[1].category, 'TECNOLOGIA');
  assert.equal(JSON.parse(await readFile(join(root, 'data', 'archive.json'), 'utf8'))[0].category, 'COMUNITAT VALENCIANA');
  assert.equal(JSON.parse(await readFile(join(root, 'data', 'arxiu.json'), 'utf8')).editions[0].items[0].category, 'COMUNITAT VALENCIANA');
  assert.equal(JSON.parse(await readFile(join(stateDir, 'archive.json'), 'utf8')).items[0].category, 'COMUNITAT VALENCIANA');
  // Segona passada: res a fer.
  assert.match(run(['recategoritza', ...base], root).stdout, /Recategoritzades: 0/);
});

test('cap notícia sense imatge: es reté i surt quan apareix el fitxer (23.10.2026)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const stateDir = join(root, 'state');
  const first = join(root, 'first.json');
  const sense = { ...story(3) };
  delete sense.image;
  await writeFile(first, JSON.stringify([story(1), story(2), sense, story(4), story(5)]), 'utf8');
  const result = run(['ingest-news', '--input', first, '--public-dir', root, '--state-dir', stateDir, '--date', '2026-10-23'], root);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /noticia-de-prova-3\) no té imatge/);
  let published = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.equal(published.length, 4);
  assert.ok(published.every(item => item.image));
  const held = JSON.parse(await readFile(join(stateDir, 'sense-imatge.json'), 'utf8'));
  assert.deepEqual(held.items.map(item => item.slug), ['noticia-de-prova-3']);

  // La sessió desa la imatge que faltava: al lot següent la notícia entra sola.
  await mkdir(join(root, 'assets'), { recursive: true });
  await writeFile(join(root, 'assets', 'noticia-de-prova-3-20261023.jpg'), 'jpg', 'utf8');
  const second = join(root, 'second.json');
  await writeFile(second, JSON.stringify([story(6), story(7), story(8), story(9), story(10)]), 'utf8');
  assert.equal(run(['ingest-news', '--input', second, '--public-dir', root, '--state-dir', stateDir, '--date', '2026-10-23'], root).status, 0);
  published = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.equal(published.length, 10);
  assert.equal(published.find(item => item.slug === 'noticia-de-prova-3').image, './assets/noticia-de-prova-3-20261023.jpg');
  assert.ok(published.every(item => item.image));
  const heldAfter = JSON.parse(await readFile(join(stateDir, 'sense-imatge.json'), 'utf8'));
  assert.equal(heldAfter.items.length, 0);
});

test('la ç perduda es corregeix sola al titular, però no a l\'slug ni a les URL (26.10.2026)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const input = join(root, 'lot.json');
  const items = Array.from({ length: 5 }, (_, index) => story(index + 1));
  Object.assign(items[0], {
    slug: 'meta-accions-sense-vot-financar-ia',
    title: 'Meta crearà una nova classe d\'accions sense dret de vot per tenir més maneres de financar la inversió en IA',
    excerpt: 'COMENCAR ara: el llancament és capac de tot.',
    body: 'Comencar és fàcil. Els bancs financen el projecte i la forca, la placa i la peca no canvien. Font: https://example.com/financar-ia?q=comencar'
  });
  await writeFile(input, JSON.stringify(items), 'utf8');
  const result = run(['ingest-news', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-10-25'], root);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /ortografia corregida a «meta-accions-sense-vot-financar-ia»: financar → finançar/);
  const meta = parseAssignment(await readFile(join(root, 'news.js'), 'utf8')).find(item => item.slug === 'meta-accions-sense-vot-financar-ia');
  assert.ok(meta, 'l\'slug no canvia');
  assert.match(meta.title, /maneres de finançar la inversió/);
  assert.equal(meta.excerpt, 'COMENÇAR ara: el llançament és capaç de tot.');
  assert.equal(meta.body, 'Començar és fàcil. Els bancs financen el projecte i la forca, la placa i la peca no canvien. Font: https://example.com/financar-ia?q=comencar');
  const latest = JSON.parse(await readFile(join(root, 'content', 'latest.json'), 'utf8'));
  assert.ok(!latest.items.some(item => /financar/.test(item.title)));
});

test('corregeix arregla la ç a l\'edició publicada, a l\'hemeroteca i al radar sense lot nou (26.10.2026)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-orto-'));
  const stateDir = join(root, 'state');
  const items = Array.from({ length: 5 }, (_, index) => story(index + 1));
  Object.assign(items[0], { slug: 'meta-financar-ia', title: 'Meta busca maneres de financar la IA' });
  await mkdir(join(root, 'data'), { recursive: true });
  await mkdir(stateDir, { recursive: true });
  await writeFile(join(stateDir, 'news-state.json'), JSON.stringify({ editionDate: '2026-10-25', batches: 4, items }), 'utf8');
  await writeFile(join(stateDir, 'archive.json'), JSON.stringify({ items }), 'utf8');
  await writeFile(join(root, 'data', 'archive.json'), JSON.stringify(items), 'utf8');
  await writeFile(join(root, 'data', 'arxiu.json'), JSON.stringify({ editions: [{ date: '25.10.2026', items }] }), 'utf8');
  await writeFile(join(root, 'news.js'), `window.IA_NEWS = ${JSON.stringify(items)};\n`, 'utf8');
  await writeFile(join(root, 'radar.js'), `window.IA_RADAR = ${JSON.stringify([{ place: 'Barcelona', category: 'EMPRESA', date: '25.10.2026', title: 'Una startup de Barcelona vol comencar a financar robots', summary: 'Resum.', detail: 'Detall.', source: 'Font', url: 'https://example.com/r' }])};\n`, 'utf8');
  const base = ['--public-dir', root, '--state-dir', stateDir];
  const result = run(['corregeix', ...base], root);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Ortografia: 2\./);
  const news = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.equal(news[0].title, 'Meta busca maneres de finançar la IA');
  assert.equal(news[0].slug, 'meta-financar-ia');
  assert.equal(JSON.parse(await readFile(join(root, 'data', 'archive.json'), 'utf8'))[0].title, 'Meta busca maneres de finançar la IA');
  assert.equal(JSON.parse(await readFile(join(root, 'data', 'arxiu.json'), 'utf8')).editions[0].items[0].title, 'Meta busca maneres de finançar la IA');
  assert.equal(JSON.parse(await readFile(join(stateDir, 'news-state.json'), 'utf8')).items[0].title, 'Meta busca maneres de finançar la IA');
  const radar = parseAssignment(await readFile(join(root, 'radar.js'), 'utf8'));
  assert.equal(radar[0].title, 'Una startup de Barcelona vol començar a finançar robots');
  assert.equal(radar[0].category, 'EMPRESA');
  // Segona passada: res a fer.
  assert.match(run(['corregeix', ...base], root).stdout, /Recategoritzades: 0\. Ortografia: 0\./);
});

// ── Enquadrament de les il·lustracions (31.10.2026; 50% des del 02.11.2026): meitat de cara ────────────
function enquadra(items, cwd, retrats) {
  const input = join(cwd, `lot-${Math.random().toString(36).slice(2)}.json`);
  const args = ['enquadraments', '--input', input, '--json'];
  if (retrats) args.push('--retrats', retrats);
  return writeFile(input, JSON.stringify(items), 'utf8').then(() => {
    const result = run(args, cwd);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  });
}

test('enquadraments: les notícies amb una persona del banc de retrats porten RETRAT i no compten per a la quota', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const retrats = join(root, 'retrats.json');
  await writeFile(retrats, JSON.stringify({ persones: [
    { nom: 'Dario Amodei', alies: ['Amodei'], wikidata: 'Q1', noSi: ['Daniela Amodei'] },
    { nom: 'Salvador Illa', alies: ['Illa'], wikidata: 'Q2' }
  ] }), 'utf8');
  const lot = [
    { slug: 'a', title: 'Amodei avisa dels riscos dels agents' },
    { slug: 'b', title: 'Daniela Amodei parla a Lisboa' },
    { slug: 'c', title: 'Una illa de Mallorca prova sensors amb IA' },
    { slug: 'd', title: 'El president Illa inaugura un centre' },
    { slug: 'e', title: 'Un hospital fa servir IA per a les urgències' }
  ];
  const resultat = await enquadra(lot, root, retrats);
  const per = Object.fromEntries(resultat.map(item => [item.slug, item.enquadrament]));
  assert.equal(per.a, 'retrat');
  assert.equal(per.d, 'retrat');
  assert.notEqual(per.b, 'retrat', '«Daniela Amodei» no és el Dario');
  assert.notEqual(per.c, 'retrat', '«illa» en minúscula no és el president');
  assert.equal(resultat.find(item => item.slug === 'a').persona, 'Dario Amodei');
});

test('enquadraments: és determinista i a la llarga surt de cara el 50% de les il·lustracions', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const lot = n => Array.from({ length: 5 }, (_, i) => ({ slug: `noticia-${n}-${i}`, title: `Notícia ${n}-${i}` }));
  const primer = await enquadra(lot(1), root);
  assert.deepEqual(await enquadra(lot(1), root), primer, 'el mateix lot dona sempre el mateix repartiment');
  let cara = 0;
  let total = 0;
  for (let n = 0; n < 200; n += 1) {
    const resultat = await enquadra(lot(n), root);
    const deCara = resultat.filter(item => item.enquadrament === 'de-cara').length;
    assert.ok(deCara === 2 || deCara === 3, `un lot de 5 en porta 2 o 3 de cara, no ${deCara}`);
    cara += deCara;
    total += resultat.length;
  }
  assert.ok(Math.abs(cara / total - 0.5) < 0.05, `proporció de cara: ${(cara / total).toFixed(3)}`);
});

test('club de lectura: el calendari del llibre del mes és vàlid (03.11.2026)', () => {
  const club = JSON.parse(readFileSync(resolve(import.meta.dirname, '..', '..', 'public', 'data', 'club-lectura.json'), 'utf8'));
  const ids = new Set(club.llibres.map((b) => b.id));
  const calendari = club.calendari_llibre_del_mes;
  assert.ok(Array.isArray(calendari) && calendari.length > 0, 'falta calendari_llibre_del_mes');
  const mesos = calendari.map((e) => e.mes);
  assert.deepEqual([...mesos].sort(), mesos, 'el calendari ha d\'anar per ordre de mes');
  assert.equal(new Set(mesos).size, mesos.length, 'hi ha mesos repetits');
  for (const e of calendari) {
    assert.match(e.mes, /^\d{4}-(0[1-9]|1[0-2])$/, `mes mal escrit: ${e.mes}`);
    assert.ok(ids.has(e.id), `el llibre ${e.id} (${e.mes}) no és al club`);
    assert.ok(e.motiu && e.motiu.length > 20, `falta el motiu de ${e.mes}`);
    const llibre = club.llibres.find((b) => b.id === e.id);
    assert.ok(llibre.pregunta, `el llibre ${e.id} no té pregunta per al debat`);
  }
  assert.ok(ids.has(club.llibre_del_mes.id), 'llibre_del_mes (recurs) apunta a un llibre que no hi és');
});

test('club de lectura: llibre_del_mes es posa sol al dia segons el calendari (03.11.2026)', async () => {
  const { sincronitza, triaDelMes } = await import(resolve(import.meta.dirname, '..', 'scripts', 'club-llibre-del-mes.mjs'));
  const original = readFileSync(resolve(import.meta.dirname, '..', '..', 'public', 'data', 'club-lectura.json'), 'utf8');
  const primer = JSON.parse(original).calendari_llibre_del_mes[0];
  // El workflow sincronitza el fitxer al mes en curs abans dels tests (01.12.2026):
  // partim sempre del primer mes del calendari perquè el test no depengui de la data.
  const text = sincronitza(original, primer.mes) ?? original;
  const club = JSON.parse(text);
  assert.equal(triaDelMes(club, primer.mes).id, primer.id);
  assert.equal(triaDelMes(club, '2000-01'), null, 'abans del calendari no ha de triar res');
  const segon = club.calendari_llibre_del_mes[1];
  const nou = sincronitza(text, segon.mes);
  assert.ok(nou, 'en canviar de mes hi ha d\'haver canvi');
  const d = JSON.parse(nou);
  assert.deepEqual(d.llibre_del_mes, { id: segon.id, mes: segon.mes, motiu: segon.motiu });
  assert.deepEqual({ ...d, llibre_del_mes: null }, { ...club, llibre_del_mes: null }, 'no ha de tocar res més');
  assert.equal(sincronitza(nou, segon.mes), null, 'ha de ser idempotent');
});

test('amb --max-feed 5, la sisena de feed va a la reserva i surt primer al lot següent (24.11.2026)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  const radarOnly = {
    ...story(1),
    slug: 'empresa-gandia-ia-radar',
    sourceUrl: 'https://example.com/gandia-radar',
    category: 'EMPRESA',
    title: 'Una empresa de Gandia desplega IA a producció',
    excerpt: 'Cas d’ús real d’una pime local.',
    seccio: 'radar'
  };
  const first = join(root, 'lot-1.json');
  await writeFile(first, JSON.stringify([...[2, 3, 5, 6, 7, 9].map(number => story(number)), radarOnly]), 'utf8');
  const result = run(['ingest-news', '--input', first, '--public-dir', root, '--state-dir', state, '--date', '2026-11-24', '--max-feed', '5'], root);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /noticia-de-prova-9\) passa a la reserva/);
  let feed = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.equal(feed.length, 5);
  assert.ok(!feed.some(item => item.slug === 'noticia-de-prova-9'), 'la sisena encara no surt');
  const radar = parseAssignment(await readFile(join(root, 'radar.js'), 'utf8'));
  assert.ok(radar.some(item => item.title === 'Una empresa de Gandia desplega IA a producció'), 'la de radar entra igualment al radar');
  const reserva = JSON.parse(await readFile(join(state, 'reserva-feed.json'), 'utf8'));
  assert.deepEqual(reserva.items.map(item => item.slug), ['noticia-de-prova-9']);

  // Lot següent amb 5 de noves: la reservada surt primer i la cinquena nova passa a la reserva.
  const second = join(root, 'lot-2.json');
  await writeFile(second, JSON.stringify([10, 11, 13, 14, 15].map(number => story(number))), 'utf8');
  const result2 = run(['ingest-news', '--input', second, '--public-dir', root, '--state-dir', state, '--date', '2026-11-24', '--max-feed', '5'], root);
  assert.equal(result2.status, 0, result2.stderr);
  feed = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.equal(feed.length, 10);
  assert.equal(feed[0].slug, 'noticia-de-prova-9', 'la reservada encapçala el lot següent');
  assert.ok(!feed.some(item => item.slug === 'noticia-de-prova-15'));
  const reserva2 = JSON.parse(await readFile(join(state, 'reserva-feed.json'), 'utf8'));
  assert.deepEqual(reserva2.items.map(item => item.slug), ['noticia-de-prova-15']);

  // Lot següent de 4 (l'agent ja ha descomptat la reservada): no en sobra cap.
  const third = join(root, 'lot-3.json');
  await writeFile(third, JSON.stringify([17, 18, 19, 21].map(number => story(number))), 'utf8');
  assert.equal(run(['ingest-news', '--input', third, '--public-dir', root, '--state-dir', state, '--date', '2026-11-24', '--max-feed', '5'], root).status, 0);
  feed = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.equal(feed.length, 15);
  assert.ok(feed.some(item => item.slug === 'noticia-de-prova-15'));
  assert.deepEqual(JSON.parse(await readFile(join(state, 'reserva-feed.json'), 'utf8')).items, []);
});

test('la reserva passa a l’endemà, però no més enllà, i no duplica una notícia que el lot torna a portar', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  await mkdir(state, { recursive: true });
  await writeFile(join(state, 'reserva-feed.json'), JSON.stringify({ editionDate: '2026-11-24', items: [story(30), story(31)] }), 'utf8');
  const lot = join(root, 'lot.json');
  await writeFile(lot, JSON.stringify([story(31), story(32), story(33), story(34)]), 'utf8');
  assert.equal(run(['ingest-news', '--input', lot, '--public-dir', root, '--state-dir', state, '--date', '2026-11-25', '--max-feed', '5'], root).status, 0);
  const feed = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  assert.deepEqual(feed.map(item => item.slug).sort(), ['noticia-de-prova-30', 'noticia-de-prova-31', 'noticia-de-prova-32', 'noticia-de-prova-33', 'noticia-de-prova-34']);

  await writeFile(join(state, 'reserva-feed.json'), JSON.stringify({ editionDate: '2026-11-20', items: [story(40)] }), 'utf8');
  const lot2 = join(root, 'lot-2.json');
  await writeFile(lot2, JSON.stringify([story(41)]), 'utf8');
  const result = run(['ingest-news', '--input', lot2, '--public-dir', root, '--state-dir', state, '--date', '2026-11-25', '--max-feed', '5'], root);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /massa antiga/);
  assert.ok(!parseAssignment(await readFile(join(root, 'news.js'), 'utf8')).some(item => item.slug === 'noticia-de-prova-40'));
});

test('sense --max-feed no es talla res', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const input = join(root, 'batch.json');
  await writeFile(input, JSON.stringify([2, 3, 5, 6, 7, 9].map(number => story(number))), 'utf8');
  assert.equal(run(['ingest-news', '--input', input, '--public-dir', root, '--state-dir', join(root, 'state'), '--date', '2026-11-24'], root).status, 0);
  assert.equal(parseAssignment(await readFile(join(root, 'news.js'), 'utf8')).length, 6);
});

test('canvia-titol posa el titular nou a l’edició del dia, l’hemeroteca i el radar sense tocar l’slug (29.11.2026)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ia-content-hub-'));
  const state = join(root, 'state');
  const input = join(root, 'lot.json');
  const items = Array.from({ length: 5 }, (_, index) => story(index + 1));
  items[0] = { ...items[0], title: 'Un titular massa llarg sobre Vic que ningú no entén a la primera lectura', seccio: 'catalunya', body: 'Una empresa de Vic, a Osona, fa servir la IA.' };
  await writeFile(input, JSON.stringify(items), 'utf8');
  assert.equal(run(['ingest-news', '--input', input, '--public-dir', root, '--state-dir', state], root).status, 0);
  const slug = items[0].slug;
  const result = run(['canvia-titol', '--slug', slug, '--title', 'Empreses de Vic expliquen com fan servir la IA', '--public-dir', root, '--state-dir', state], root);
  assert.equal(result.status, 0, result.stderr);
  const published = parseAssignment(await readFile(join(root, 'news.js'), 'utf8'));
  const peca = published.find(item => item.slug === slug);
  assert.equal(peca.title, 'Empreses de Vic expliquen com fan servir la IA');
  assert.equal(peca.body, 'Una empresa de Vic, a Osona, fa servir la IA.');
  const articles = JSON.parse(await readFile(join(root, 'data', 'articles.json'), 'utf8'));
  assert.equal(articles.items.find(item => item.slug === slug).title, 'Empreses de Vic expliquen com fan servir la IA');
  const radar = parseAssignment(await readFile(join(root, 'radar.js'), 'utf8'));
  const senyal = radar.find(item => item.slug === slug);
  if (senyal) assert.equal(senyal.title, 'Empreses de Vic expliquen com fan servir la IA');
  const desat = JSON.parse(await readFile(join(state, 'news-state.json'), 'utf8'));
  assert.equal(desat.items.find(item => item.slug === slug).title, 'Empreses de Vic expliquen com fan servir la IA');
  const cap = run(['canvia-titol', '--slug', 'no-existeix', '--title', 'X', '--public-dir', root, '--state-dir', state], root);
  assert.notEqual(cap.status, 0);
});

test('Peça sense àudio: "audio": false no fa MP3 ni posa cap lector (10.12.2026)', async () => {
  const arrel = resolve(import.meta.dirname, '..', '..');
  const py = spawnSync('python3', ['-c', [
    'import importlib.util',
    `spec = importlib.util.spec_from_file_location("g", ${JSON.stringify(join(arrel, 'automation', 'scripts', 'genera_audio.py'))})`,
    'g = importlib.util.module_from_spec(spec); spec.loader.exec_module(g)',
    'print(g.sense_audio({"title": "x", "audio": False}))',
    'print(g.sense_audio({"title": "x"}))',
    'print(g.sense_audio({"title": "x", "audio": True}))',
  ].join('\n')], { encoding: 'utf8' });
  assert.equal(py.status, 0, py.stderr);
  assert.deepEqual(py.stdout.trim().split('\n'), ['True', 'False', 'False']);
  const gen = readFileSync(join(arrel, 'automation', 'scripts', 'genera_audio.py'), 'utf8');
  assert.match(gen, /if sense_audio\(data\):\s*\n\s*print\([^\n]*\)\s*\n\s*continue/);
  for (const [fitxer, v] of [['tribuna.html', 't'], ['empresa.html', 't'], ['estudi.html', 'e']]) {
    const html = readFileSync(join(arrel, 'public', fitxer), 'utf8');
    assert.match(html, new RegExp(`if \\(${v}\\.audio === false\\) \\{ document\\.getElementById\\('lector'\\)\\.hidden = true; \\}\\s*else window\\.IALector\\.init\\(`), fitxer);
  }
});
