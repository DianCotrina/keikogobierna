/**
 * Everything the per-commitment pages (/compromisos/<slug>/) and their hub need
 * beyond what started.mjs already computes: titles and descriptions that fit a
 * results page, the order of the hub, and how a measurement reads.
 */
import { formatDateEs } from './format.mjs';
import { commitmentLastModified } from './freshness.mjs';

const KIND_LABEL = {
  proposal: 'Propuesta',
  first_100_days: 'Acción de los primeros 100 días',
  goal: 'Meta al 2031',
};

/** "Propuesta", "Acción de los primeros 100 días" or "Meta al 2031". */
export const kindLabel = (kind) => KIND_LABEL[kind] ?? 'Compromiso';

/**
 * `text` cut to at most `max` characters at a word boundary, ending in an
 * ellipsis; whole when it already fits. Trailing punctuation goes before the
 * ellipsis so it never reads ",…".
 */
export function clipAtWord(text, max) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const room = clean.slice(0, max); // max - 1 characters plus the ellipsis
  const cut = room.slice(0, room.lastIndexOf(' ')) || clean.slice(0, max - 1);
  return `${cut.replace(/[\s,;:.\-–—(]+$/, '')}…`;
}

/**
 * id → <title> for every row: the promise cut to fit 60 characters. The plan
 * repeats some promises word for word under two topics; those get the topic
 * name so no two pages share a title.
 * @param {{ id: string, code: string, text: string, topic: { name: string } }[]} rows
 */
export function commitmentTitles(rows, max = 60) {
  const base = new Map(rows.map((row) => [row.id, clipAtWord(row.text, max)]));
  const count = new Map();
  for (const title of base.values()) count.set(title, (count.get(title) ?? 0) + 1);
  const titles = new Map();
  for (const row of rows) {
    if (count.get(base.get(row.id)) === 1) {
      titles.set(row.id, base.get(row.id));
      continue;
    }
    const suffix = ` (${row.topic.name} ${row.code})`;
    const short = ` (${row.code})`;
    const tail = suffix.length <= max / 2 ? suffix : short;
    titles.set(row.id, `${clipAtWord(row.text, max - tail.length)}${tail}`);
  }
  return titles;
}

const STATUS_PHRASE = { in_progress: 'en progreso', fulfilled: 'cumplido' };

/**
 * Meta description, at most `max` characters: topic, status, the promise as
 * far as it fits, and the latest certified norma with its date.
 * @param {{ text: string, status: string, topic: { name: string },
 *   norms: { norma: string, date: string }[] }} row
 */
export function commitmentDescription(row, max = 160) {
  const latest = row.norms.at(-1);
  const head = `${row.topic.name}, ${STATUS_PHRASE[row.status] ?? 'iniciado'}: «`;
  const tail = latest ? `». Última norma: ${latest.norma}, del ${formatDateEs(latest.date)}.` : '».';
  return `${head}${clipAtWord(row.text, max - head.length - tail.length)}${tail}`;
}

/**
 * Rows with the date of their latest movement, newest first; ties keep plan
 * order so the list is stable between builds.
 */
export function byLatestMovement(rows, tracking) {
  return rows
    .map((row, index) => ({ row, index, lastModified: commitmentLastModified(tracking, row.id) }))
    .sort((a, b) => (b.lastModified ?? '').localeCompare(a.lastModified ?? '') || a.index - b.index)
    .map(({ row, lastModified }) => ({ ...row, last_modified: lastModified }));
}

// Grouped by hand, as Peruvian press writes amounts (1,000,000.50), rather than
// through Intl: the build must not depend on the ICU data the host ships.
function groupDigits(value, decimals) {
  const [whole, fraction] = Math.abs(value).toFixed(decimals).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${value < 0 ? '−' : ''}${grouped}${fraction ? `.${fraction}` : ''}`;
}

/** A measurement value in its unit: "S/ 7,360,112.76", "12.5 %", "340 km". */
export function formatMeasure(value, unit) {
  if (unit === 'PEN') return `S/ ${groupDigits(value, Number.isInteger(value) ? 0 : 2)}`;
  const number = groupDigits(value, Number.isInteger(value) ? 0 : 2).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  if (!unit) return number;
  return `${number} ${unit}`;
}
