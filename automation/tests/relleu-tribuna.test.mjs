import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const window = {};
new Function('window', 'document', readFileSync(new URL('../../public/peces.js', import.meta.url), 'utf8'))(window, {});
const { relleuTribuna } = window.IAPeces;
const article = (date, extra = {}) => ({ title: 'Article', date, ...extra });
const conversa = (date) => ({ title: `Conversa ${date}`, date, serie: 'converses' });
const arxiu = [conversa('04.01.2027'), conversa('03.01.2027'), { title: 'x', date: '03.01.2027', serie: 'veus-de-civicai' }, conversa('02.01.2027')];
const el = (d, hora = '12:00:00+01:00') => new Date(`${d}T${hora}`);

test("l'article ocupa la tribuna dos dies", () => {
  assert.equal(relleuTribuna(article('03.01.2027'), arxiu, el('2027-01-03')), null);
  assert.equal(relleuTribuna(article('03.01.2027'), arxiu, el('2027-01-04', '23:59:00+01:00')), null);
});
test("el tercer dia hi entra l'última entrevista que ja ha sortit de Converses", () => {
  assert.equal(relleuTribuna(article('02.01.2027'), arxiu, el('2027-01-04', '00:01:00+01:00')).title, 'Conversa 03.01.2027');
});
test('una peça de prestigi hi és els dies que marca portada_dies', () => {
  assert.equal(relleuTribuna(article('31.12.2026', { portada_dies: 7 }), arxiu, el('2027-01-04')), null);
});
test("sense cap entrevista posterior a l'article, l'article es queda", () => {
  assert.equal(relleuTribuna(article('03.01.2027'), arxiu, el('2027-01-09')), null);
  assert.equal(relleuTribuna(article('01.01.2027'), [], el('2027-01-09')), null);
  assert.equal(relleuTribuna(null, arxiu, el('2027-01-09')), null);
});
