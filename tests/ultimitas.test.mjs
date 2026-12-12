import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  CLASSES, DEFAULT_SOURCE, collectedAt, dateLine, fetchToday, filterOptions, isNewer,
  loadTodayAtBuild, newsItemList, normalizeArticle, parseToday,
} from '../src/lib/ultimitas.mjs';

// A real capture of today.json from the ultimitas-data branch (2026-12-12).
const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/ultimitas-today.json', import.meta.url), 'utf8'));
const clone = () => structuredClone(FIXTURE);

const okResponse = (body) => ({ ok: true, status: 200, json: async () => body });

// --- parseToday on the real payload ---------------------------------------

test('the captured payload parses into every article, newest first', () => {
  const today = parseToday(FIXTURE);
  assert.equal(today.date, FIXTURE.date);
  assert.equal(today.generated, FIXTURE.generated);
  assert.equal(today.articles.length, FIXTURE.articles.length);
  const times = today.articles.map((a) => a.publishedMs);
  assert.deepEqual(times, [...times].sort((a, b) => b - a));
});

test('outlets come out in order of first appearance, and drive the chips', () => {
  const today = parseToday(FIXTURE);
  assert.deepEqual(today.sources, [...new Set(today.articles.map((a) => a.source))]);
  assert.deepEqual(filterOptions(today.sources), today.sources.length > 1 ? ['all', ...today.sources] : []);
});

test('each article carries the strings both renderers draw', () => {
  const [first] = parseToday(FIXTURE).articles;
  const raw = FIXTURE.articles.find((a) => a.title === first.title);
  assert.equal(first.source, raw.source);
  assert.equal(first.href, raw.url);
  assert.equal(first.linkText, `Leer en ${raw.source} →`);
  // Lima wall-clock time, then the byline.
  assert.match(first.meta, new RegExp(`^\\d{2}:\\d{2} · ${raw.author}$`));
});

test('the meta line is Lima time, not UTC', () => {
  const a = normalizeArticle({ title: 't', url: 'https://x.pe/', published: '2026-12-11T21:14:27+00:00', author: '' });
  assert.equal(a.meta, '16:14');
});

test('a record without source is El Comercio (pre-source schema)', () => {
  const data = clone();
  delete data.articles[0].source;
  const a = parseToday(data).articles.find((x) => x.title === FIXTURE.articles[0].title.trim());
  assert.equal(a.source, DEFAULT_SOURCE);
});

test('an unsafe url keeps the card but drops the link', () => {
  const a = normalizeArticle({ ...FIXTURE.articles[0], url: 'javascript:alert(1)' });
  assert.equal(a.href, '');
  assert.ok(a.title);
});

test('records without a title or with a broken date are dropped, siblings survive', () => {
  const data = clone();
  data.articles.push({ ...data.articles[0], title: '' }, { ...data.articles[0], published: 'ayer' }, null);
  assert.equal(parseToday(data).articles.length, FIXTURE.articles.length);
});

test('unusable payloads parse to null', () => {
  const noArticles = { ...clone(), articles: [] };
  const allBad = { ...clone(), articles: [{ title: 'x' }] };
  for (const bad of [null, undefined, 'x', [], {}, { ...clone(), date: '11/12/2026' }, { ...clone(), articles: 'x' }, noArticles, allBad]) {
    assert.equal(parseToday(bad), null, JSON.stringify(bad)?.slice(0, 40));
  }
});

test('a missing or garbage generated keeps the list but no timestamp', () => {
  assert.equal(parseToday({ ...clone(), generated: undefined }).generated, null);
  assert.equal(parseToday({ ...clone(), generated: 'pronto' }).generated, null);
});

// --- date lines -------------------------------------------------------------

test('the heading flags a day that is not the reference day', () => {
  assert.equal(dateLine('2026-12-11', '2026-12-11'), 'Ultimitas del 11 de diciembre de 2026');
  assert.equal(dateLine('2026-12-11', '2026-12-12'), 'Ultimitas del 11 de diciembre de 2026 · último día con noticias');
});

test('the collection line is in Lima time and keeps the raw ISO for <time>', () => {
  const c = collectedAt(FIXTURE.generated); // 2026-12-12T08:36:31Z
  assert.equal(c.datetime, FIXTURE.generated);
  assert.equal(c.day, '2026-12-12');
  assert.equal(c.text, '12 de diciembre de 2026 a las 03:36');
  assert.equal(collectedAt(null), null);
  assert.equal(collectedAt('nope'), null);
});

test('a Lima-evening collection stays on the Lima day', () => {
  assert.equal(collectedAt('2026-12-13T02:00:00+00:00').day, '2026-12-12');
});

// --- refresh decision -------------------------------------------------------

test('only a strictly newer payload replaces what is shown', () => {
  const shown = '2026-12-12T08:36:31+00:00';
  assert.equal(isNewer(shown, shown), false);
  assert.equal(isNewer('2026-12-12T02:00:00+00:00', shown), false);
  assert.equal(isNewer('2026-12-12T14:00:00+00:00', shown), true);
  assert.equal(isNewer(null, shown), false);
  assert.equal(isNewer('2026-12-12T14:00:00+00:00', undefined), true);
});

// --- structured data --------------------------------------------------------

test('ItemList lists the linked headlines in page order', () => {
  const today = parseToday(FIXTURE);
  const list = newsItemList(today.articles);
  assert.equal(list['@type'], 'ItemList');
  assert.equal(list.numberOfItems, today.articles.length);
  assert.deepEqual(list.itemListElement.map((i) => i.position), today.articles.map((_, i) => i + 1));
  assert.deepEqual(list.itemListElement.map((i) => i.url), today.articles.map((a) => a.href));
});

test('ItemList skips headlines whose link was unsafe', () => {
  const articles = parseToday(FIXTURE).articles.map((a, i) => (i === 0 ? { ...a, href: '' } : a));
  const list = newsItemList(articles);
  assert.equal(list.numberOfItems, articles.length - 1);
  assert.equal(list.itemListElement[0].position, 1);
});

// --- fetching: never the network -------------------------------------------

test('fetchToday parses a 200 and passes a timeout signal', async () => {
  let seen;
  const today = await fetchToday({ url: 'https://x/', timeoutMs: 50, fetchImpl: async (url, init) => { seen = init; return okResponse(clone()); } });
  assert.equal(today.articles.length, FIXTURE.articles.length);
  assert.ok(seen.signal instanceof AbortSignal);
});

test('the build load turns every failure into null and one warning', async () => {
  const failures = {
    offline: async () => { throw new TypeError('fetch failed'); },
    'non-200': async () => ({ ok: false, status: 404, json: async () => ({}) }),
    'malformed JSON': async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token'); } }),
    'empty payload': async () => okResponse({ date: '2026-12-11', articles: [] }),
  };
  for (const [name, fetchImpl] of Object.entries(failures)) {
    const warnings = [];
    const result = await loadTodayAtBuild({ url: 'https://x/', fetchImpl, warn: (m) => warnings.push(m) });
    assert.equal(result, null, name);
    assert.equal(warnings.length, 1, name);
    assert.match(warnings[0], /^\[ultimitas\] /, name);
  }
});

test('the build load gives up on a hung server instead of stalling the build', async () => {
  // Honours the abort signal the way undici's fetch does.
  const hang = (url, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
  });
  const warnings = [];
  const started = Date.now();
  const result = await loadTodayAtBuild({ url: 'https://x/', fetchImpl: hang, timeoutMs: 30, warn: (m) => warnings.push(m) });
  assert.equal(result, null);
  assert.equal(warnings.length, 1);
  assert.ok(Date.now() - started < 2000);
});

// --- the two renderers share one source of markup ---------------------------

test('card markup is defined once: both renderers take classes from CLASSES', () => {
  const astro = readFileSync('src/components/Ultimitas/Ultimitas.astro', 'utf8');
  const client = readFileSync('src/components/Ultimitas/ultimitas.ts', 'utf8');
  for (const [key, value] of Object.entries(CLASSES)) {
    for (const [name, text] of [['Ultimitas.astro', astro], ['ultimitas.ts', client]]) {
      assert.ok(text.includes(`CLASSES.${key}`), `${name} does not use CLASSES.${key}`);
      // A card-only class string written out literally would be a second copy
      // to drift. (summary/link classes are shared with the static error card.)
      if (['card', 'head', 'meta', 'title'].includes(key)) assert.ok(!text.includes(value), `${name} hard-codes CLASSES.${key}`);
    }
  }
});
