import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlan, loadTracking } from '../src/lib/plan.mjs';
import { commitmentPath, imageSlug, startedCommitments } from '../src/lib/started.mjs';
import { commitmentLastModified, latestDate, pageLastModified } from '../src/lib/freshness.mjs';
import { timelineEntries } from '../src/lib/timeline.mjs';
import { byLatestMovement, clipAtWord, commitmentDescription, commitmentTitles, formatMeasure, kindLabel } from '../src/lib/commitment.mjs';

const tracking = loadTracking();
const rows = startedCommitments({ today: '2026-12-12', tracking });

test('clipAtWord keeps short text whole and cuts long text at a word', () => {
  assert.equal(clipAtWord('Formalización del agua.', 60), 'Formalización del agua.');
  assert.equal(clipAtWord('uno dos tres cuatro', 12), 'uno dos…');
  // Punctuation before the cut goes, so it never reads ",…".
  assert.equal(clipAtWord('Plan de Emergencia, contra la inseguridad', 22), 'Plan de Emergencia…');
  assert.ok(clipAtWord('a'.repeat(80), 60).length <= 60, 'one long word still fits');
});

test('every started commitment gets a title of at most 60 characters, none repeated', () => {
  const titles = commitmentTitles(rows);
  assert.equal(titles.size, rows.length);
  for (const [id, title] of titles) assert.ok(title.length <= 60, `${id}: ${title.length} chars`);
  assert.equal(new Set(titles.values()).size, rows.length, 'titles must be unique');
});

test('a promise the plan repeats under two topics still gets two titles', () => {
  const text = 'Reforma integral del sistema de justicia, acompañada por sus propios actores, tal como el Poder Judicial.';
  const titles = commitmentTitles([
    { id: 't1-1.P28', code: 'P28', text, topic: { name: 'Orden ciudadano' } },
    { id: 't1-4.P10', code: 'P10', text, topic: { name: 'Orden jurídico' } },
  ]);
  assert.notEqual(titles.get('t1-1.P28'), titles.get('t1-4.P10'));
  for (const title of titles.values()) assert.ok(title.length <= 60);
});

test('every description fits 160 characters, is unique and names the latest norma', () => {
  const descriptions = rows.map((row) => commitmentDescription(row));
  rows.forEach((row, index) => {
    const description = descriptions[index];
    assert.ok(description.length <= 160, `${row.id}: ${description.length} chars`);
    assert.ok(description.includes(row.norms.at(-1).norma), `${row.id}: latest norma missing`);
    assert.ok(description.includes(row.status === 'fulfilled' ? 'cumplido' : 'en progreso'));
  });
  assert.equal(new Set(descriptions).size, rows.length, 'descriptions must be unique');
});

test('commitment paths reuse the image slug', () => {
  assert.equal(commitmentPath('t2-7.C03'), '/compromisos/t2-7-c03/');
  for (const row of rows) assert.equal(commitmentPath(row.id), `/compromisos/${imageSlug(row.id)}/`);
});

test('a commitment is as fresh as its newest evidence, log entry or measurement', () => {
  for (const row of rows) {
    const dates = [
      ...tracking.items[row.id].evidence.map((entry) => entry.date),
      ...tracking.log.filter((entry) => entry.item === row.id).map((entry) => entry.date),
      ...(tracking.measurements?.[row.id]?.points ?? []).map((point) => point.date),
    ];
    assert.equal(commitmentLastModified(tracking, row.id), latestDate(dates));
  }
  assert.equal(commitmentLastModified({ items: {}, log: [] }, 't9-9.P01'), null);
});

test('the sitemap dates every commitment page and the hub with the newest of them', () => {
  const map = pageLastModified({ tracking });
  const dates = rows.map((row) => map.get(commitmentPath(row.id)));
  for (const [index, date] of dates.entries()) assert.ok(date, `${rows[index].id} has no lastmod`);
  assert.equal(map.get('/compromisos/'), latestDate(dates));
});

test('the hub lists newest movement first', () => {
  const ordered = byLatestMovement(rows, tracking);
  assert.equal(ordered.length, rows.length);
  for (let i = 1; i < ordered.length; i++) assert.ok(ordered[i - 1].last_modified >= ordered[i].last_modified);
});

test('timeline rows link to the commitment page when there is one', () => {
  const pages = new Map(rows.map((row) => [row.id, commitmentPath(row.id)]));
  for (const row of timelineEntries(tracking, loadPlan(), pages)) {
    const expected = pages.get(row.item);
    if (expected) assert.equal(row.href, expected);
    else assert.ok(row.href?.endsWith(`#${row.item}`), `${row.item} lost its anchor fallback`);
  }
});

test('kinds and measurements read in Spanish', () => {
  assert.equal(kindLabel('proposal'), 'Propuesta');
  assert.equal(kindLabel('first_100_days'), 'Acción de los primeros 100 días');
  assert.equal(formatMeasure(7360112.76, 'PEN'), 'S/ 7,360,112.76');
  assert.equal(formatMeasure(1000000000, 'PEN'), 'S/ 1,000,000,000');
  assert.equal(formatMeasure(12.5, '%'), '12.5 %');
  assert.equal(formatMeasure(340, 'km'), '340 km');
});

test('the feed and the timeline link a logged commitment to its own page', async () => {
  const { commitmentPages, startedCommitments } = await import('../src/lib/started.mjs');
  const { timelineEntries } = await import('../src/lib/timeline.mjs');
  const { loadPlan, loadTracking } = await import('../src/lib/plan.mjs');
  const pages = commitmentPages();
  assert.equal(pages.size, startedCommitments().length);
  for (const row of timelineEntries(loadTracking(), loadPlan(), pages)) {
    if (pages.has(row.item)) assert.equal(row.href, pages.get(row.item));
    else assert.match(row.href, /^\/temas\/[a-z0-9-]+\/#/);
  }
});
