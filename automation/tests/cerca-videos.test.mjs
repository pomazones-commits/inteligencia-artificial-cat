// Proves de la cerca de vídeos relacionats (13.12.2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseResultats, segons, normalitzaCerques } from '../scripts/cerca-videos.mjs';
import { aplicaAssignacions, incorporaRelacionats, dataAproximada, fusiona } from '../scripts/recull-videos.mjs';

function pagina(renderers) {
  const data = { contents: { twoColumnSearchResultsRenderer: { primaryContents: { sectionListRenderer: { contents: [
    { itemSectionRenderer: { contents: renderers } }
  ] } } } } };
  return `<html><script>var ytInitialData = ${JSON.stringify(data)};</script></html>`;
}
const vr = (id, extra = {}) => ({ videoRenderer: {
  videoId: id, title: { runs: [{ text: `Títol ${id}` }] },
  ownerText: { runs: [{ text: 'IA Innova', navigationEndpoint: { browseEndpoint: { browseId: 'UC' + 'a'.repeat(22), canonicalBaseUrl: '/@IA_Innova' } } }] },
  lengthText: { simpleText: '12:34' }, publishedTimeText: { simpleText: 'hace 3 meses' }, viewCountText: { simpleText: '10 mil visualizaciones' },
  ...extra } });

test('llegeix els resultats i descarta Shorts, directes i duplicats', () => {
  const html = pagina([vr('IZeI8o8rc_4'), vr('AAAAAAAAAAA', { lengthText: { simpleText: '0:45' } }), vr('BBBBBBBBBBB', { lengthText: undefined }),
    vr('IZeI8o8rc_4'), { reelShelfRenderer: { items: [vr('CCCCCCCCCCC')] } }, vr('DDDDDDDDDDD', { lengthText: { simpleText: '1:02:00' } })]);
  const r = parseResultats(html);
  assert.deepEqual(r.map(x => x.id), ['IZeI8o8rc_4', 'DDDDDDDDDDD']);
  assert.equal(r[0].canal, 'IA Innova');
  assert.equal(r[0].canalUrl, 'https://www.youtube.com/@IA_Innova');
  assert.equal(r[0].publicat, 'hace 3 meses');
});

test('una pàgina sense ytInitialData torna null (consentiment)', () => {
  assert.equal(parseResultats('<html>consent.youtube.com</html>'), null);
});

test('segons i cerques', () => {
  assert.equal(segons('1:02:03'), 3723);
  assert.equal(segons('12:34'), 754);
  const c = normalitzaCerques([{ objectiu: 'tribuna:neurales', consultes: ['  a  b ', ''] }, { objectiu: 'dolent', consultes: ['x'] }]);
  assert.deepEqual(c, [{ objectiu: 'tribuna:neurales', consultes: ['a b'] }]);
});

test('data aproximada', () => {
  const ara = new Date('2026-12-13T00:00:00Z');
  assert.equal(dataAproximada('hace 3 días', ara).slice(0, 10), '2026-12-10');
  assert.equal(dataAproximada('2 weeks ago', ara).slice(0, 10), '2026-11-29');
  assert.equal(dataAproximada('', ara), ara.toISOString());
});

test('incorpora un vídeo de fora de la llista comprovat amb oEmbed i el lliga a una peça', async () => {
  const videos = [];
  const assignacions = [{ objectiu: 'tribuna:neurales', video: 'https://youtu.be/IZeI8o8rc_4', idioma: 'es', resum: 'Resum.' }];
  const oembed = async id => ({ title: 'La IA ha empezado a hablar', author_name: 'IA Innova', author_url: 'https://www.youtube.com/@IA_Innova' });
  const afegits = await incorporaRelacionats(videos, assignacions, { oembed, ara: new Date('2026-12-13T00:00:00Z') });
  assert.equal(afegits.length, 1);
  assert.equal(videos[0].grup, 'relacionat');
  const peces = new Map([['tribuna:neurales', { title: 'Neuralès' }]]);
  const { aplicades, rebutjades } = aplicaAssignacions(videos, assignacions, new Map(), peces);
  assert.deepEqual(rebutjades, []);
  assert.deepEqual(aplicades, ['IZeI8o8rc_4 → tribuna/neurales']);
  assert.equal(videos[0].peca, 'tribuna/neurales');
  assert.equal(videos[0].pecaTitol, 'Neuralès');
  assert.equal(videos[0].idioma, 'es');
  // Lligat i relacionat: no caduca per data a la fusió.
  videos[0].publicat = '2020-01-01T00:00:00.000Z';
  assert.equal(fusiona(videos, [], { ara: new Date('2026-12-13T00:00:00Z') }).length, 1);
});

test('rebutja peces inexistents i vídeos que YouTube no confirma', async () => {
  const videos = [];
  const assignacions = [{ objectiu: 'tribuna:no-hi-es', video: 'IZeI8o8rc_4' }, { objectiu: 'noticia:x', video: 'EEEEEEEEEEE' }];
  const oembed = async id => { if (id === 'EEEEEEEEEEE') throw new Error('HTTP 401'); return { title: 'T', author_name: 'C' }; };
  await incorporaRelacionats(videos, assignacions, { oembed });
  const { aplicades, rebutjades } = aplicaAssignacions(videos, assignacions, new Map([['x', { title: 'X' }]]), new Map());
  assert.equal(aplicades.length, 0);
  assert.equal(rebutjades.length, 2);
});

test('les assignacions antigues per slug continuen funcionant', () => {
  const videos = [{ id: 'IZeI8o8rc_4', publicat: '2026-12-01T00:00:00Z' }];
  const { aplicades } = aplicaAssignacions(videos, [{ slug: 'n1', video: 'IZeI8o8rc_4' }], new Map([['n1', { title: 'N1' }]]));
  assert.deepEqual(aplicades, ['IZeI8o8rc_4 → n1']);
});

test('consultes automàtiques d\'una peça nova', async () => {
  const { consultesAutomatiques } = await import('../scripts/cerca-videos.mjs');
  assert.deepEqual(consultesAutomatiques({ autor: 'Josep Ramon Ferrer Escoda', org: 'GRAUSTIC', titol: 'Josep Ramon Ferrer (GRAUSTIC): «La humanitat no pot córrer darrere la tecnologia»' }),
    ['Josep Ramon Ferrer Escoda GRAUSTIC', 'La humanitat no pot córrer darrere la tecnologia']);
});
