import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { preparaVideo } from '../scripts/video-del-dia.mjs';

globalThis.window = {};
await import('../../public/video-dia.js');
const { vigent } = window.IAVideoDia;
const v = { date: '2026-12-23', id: 'waeBE12rKJY', titol: 'T' };
const quan = iso => new Date(iso);

test('vídeo del dia: del vespre fins a l\'edició de les 06.05', () => {
  assert.equal(vigent(v, '2026-12-23', quan('2026-12-23T19:00:00+01:00')), true);
  assert.equal(vigent(v, '2026-12-23', quan('2026-12-24T03:00:00+01:00')), true);
  assert.equal(vigent(v, '2026-12-23', quan('2026-12-24T06:10:00+01:00')), true, 'l\'edició nova encara no ha sortit');
  assert.equal(vigent(v, '2026-12-24', quan('2026-12-24T06:12:00+01:00')), false, 'edició nova');
  assert.equal(vigent(v, '2026-12-23', quan('2026-12-24T07:00:00+01:00')), false, 'límit si el lot falla');
  assert.equal(vigent(v, undefined, quan('2026-12-24T06:05:00+01:00')), false);
  assert.equal(vigent({ ...v, date: '2027-07-31' }, '2027-07-31', quan('2027-08-01T05:59:00+02:00')), true, 'canvi de mes i hora d\'estiu');
  assert.equal(vigent(v, '2026-12-23', quan('2026-12-25T01:00:00+01:00')), false);
  assert.equal(vigent(null, '2026-12-23'), false);
});

test('vídeo del dia: valida l\'entrada i la portada el carrega', () => {
  assert.equal(preparaVideo({ video: 'https://youtu.be/waeBE12rKJY', titol: 'T', data: '2026-12-23' }).id, 'waeBE12rKJY');
  assert.equal(preparaVideo({ video: 'https://www.youtube.com/watch?v=waeBE12rKJY&t=3', titol: 'T', data: '2026-12-23' }).id, 'waeBE12rKJY');
  assert.throws(() => preparaVideo({ video: 'https://exemple.cat/waeBE12rKJY', titol: 'T', data: '2026-12-23' }));
  assert.throws(() => preparaVideo({ video: 'waeBE12rKJY', titol: '', data: '2026-12-23' }));
  const fitxa = JSON.parse(readFileSync(new URL('../../public/data/video-del-dia.json', import.meta.url)));
  assert.deepEqual(preparaVideo({ video: fitxa.id, titol: fitxa.titol, data: fitxa.date }), fitxa);
  const html = readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('./video-dia.js') > 0 && html.indexOf('./video-dia.js') < html.indexOf('./app.js'));
});
