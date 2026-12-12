/**
 * Shaping the `/ultimitas/` feed (`today.json` on the `ultimitas-data` branch).
 *
 * One module for both renderers: the page frontmatter prerenders the list at
 * build time and `Ultimitas/ultimitas.ts` refreshes it in the browser. Record
 * normalisation, link safety, ordering, the date lines and even the class
 * strings live here, so the two renderers produce the same markup and cannot
 * drift apart. Pure apart from `fetchToday`, so it runs under `node --test`.
 */
import { formatDateEs } from './format.mjs';
import { safeHttpUrl } from './safe-url.mjs';

export const DATA_URL = 'https://raw.githubusercontent.com/DianCotrina/keikogobierna/ultimitas-data/today.json';

// Records written before the source field existed are all El Comercio.
export const DEFAULT_SOURCE = 'El Comercio';

// Kept short: a build waiting on GitHub must not stall the deploy.
export const BUILD_TIMEOUT_MS = 5000;

const LIMA = 'America/Lima';
const timeFmt = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: LIMA });
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: LIMA });

/**
 * Class strings for every node of a card. Shared so the Astro template and the
 * DOM builder cannot disagree; Tailwind scans this file like any other source.
 */
export const CLASSES = {
  card: 'ultimitas-card bg-hoja rounded-lg border border-tinta/10 shadow-card p-6 sm:p-7',
  head: 'flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5',
  meta: 'font-mono text-[0.65rem] uppercase tracking-[0.14em] text-tintafina',
  source: 'ultimitas-source',
  title: 'font-sans font-bold text-lg mt-1.5 leading-snug',
  summary: 'mt-2 text-sm leading-[1.7] text-tintasuave',
  linkWrap: 'mt-3',
  link: 'nav-link font-sans text-sm font-medium',
  filter: 'ultimitas-filter',
};

function parseMs(value) {
  if (typeof value !== 'string') return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

/** The calendar day in Lima (YYYY-MM-DD) for an instant. */
export function limaDay(date = new Date()) {
  return dayFmt.format(date);
}

/**
 * One feed record, ready to draw, or `null` when it cannot be drawn honestly:
 * no title, or a `published` that is not a date (formatting it would throw and
 * take the whole list down with it).
 */
export function normalizeArticle(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  const publishedMs = parseMs(raw.published);
  if (!title || publishedMs === null) return null;

  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : DEFAULT_SOURCE;
  const author = typeof raw.author === 'string' ? raw.author.trim() : '';
  const summary = typeof raw.summary === 'string' ? raw.summary.trim() : '';
  const time = timeFmt.format(new Date(publishedMs));
  const href = typeof raw.url === 'string' ? safeHttpUrl(raw.url) : '';

  return {
    title,
    summary,
    author,
    source,
    published: raw.published,
    publishedMs,
    meta: `${time}${author ? ` · ${author}` : ''}`,
    href,
    linkText: `Leer en ${source} →`,
  };
}

/**
 * The whole payload, normalised: newest first, with the outlets in the order
 * they first appear (the filter chips). `null` for anything unusable — no
 * date, no articles, or none that survive normalisation.
 */
export function parseToday(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  if (typeof data.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) return null;
  if (!Array.isArray(data.articles)) return null;

  const articles = data.articles
    .map(normalizeArticle)
    .filter(Boolean)
    // Array#sort is stable, so equal timestamps keep the scraper's order.
    .sort((a, b) => b.publishedMs - a.publishedMs);
  if (articles.length === 0) return null;

  const generated = parseMs(data.generated) === null ? null : data.generated;
  return { date: data.date, generated, articles, sources: sourcesOf(articles) };
}

/** Distinct outlets, in order of first appearance. */
export function sourcesOf(articles) {
  return [...new Set(articles.map((a) => a.source))];
}

/** Filter chip values: none on a single-outlet day, otherwise "all" first. */
export function filterOptions(sources) {
  return sources.length < 2 ? [] : ['all', ...sources];
}

export function filterLabel(option) {
  return option === 'all' ? 'Todas' : option;
}

/**
 * Heading line. `referenceDay` is the Lima day the reader is told about: the
 * browser's today for the live refresh, the collection day for the prerender
 * (the build cannot know when the page will be read).
 */
export function dateLine(date, referenceDay) {
  const suffix = date === referenceDay ? '' : ' · último día con noticias';
  return `Ultimitas del ${formatDateEs(date)}${suffix}`;
}

export const COLLECTED_PREFIX = 'Titulares recopilados el ';
export const COLLECTED_SUFFIX = ' (hora de Lima).';

/**
 * When the scraper wrote this payload, for the `<time>` in the "recopilados"
 * line, or `null` when the payload carries no usable timestamp.
 */
export function collectedAt(generated) {
  const ms = parseMs(generated);
  if (ms === null) return null;
  const date = new Date(ms);
  return {
    datetime: generated,
    day: limaDay(date),
    text: `${formatDateEs(limaDay(date))} a las ${timeFmt.format(date)}`,
  };
}

/**
 * Whether a freshly fetched payload should replace what is already on the
 * page. Only a strictly newer `generated` does: the CDN can briefly serve an
 * older copy than the one the build saw, and an equal one is the same list.
 */
export function isNewer(fetchedGenerated, shownGenerated) {
  const shown = parseMs(shownGenerated);
  if (shown === null) return true;
  const fetched = parseMs(fetchedGenerated);
  return fetched !== null && fetched > shown;
}

/** Schema.org `ItemList` of the headlines that carry a safe link. */
export function newsItemList(articles) {
  const linked = articles.filter((a) => a.href);
  return {
    '@type': 'ItemList',
    itemListOrder: 'https://schema.org/ItemListOrderDescending',
    numberOfItems: linked.length,
    itemListElement: linked.map((a, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url: a.href,
      name: a.title,
    })),
  };
}

/** Fetch and parse; throws on timeout, non-200, bad JSON or an unusable payload. */
export async function fetchToday({ url = DATA_URL, fetchImpl = fetch, timeoutMs, init = {} } = {}) {
  // An ordinary timer, not AbortSignal.timeout(): that one is unref'd, so when
  // nothing else is pending Node exits before it fires and the promise never
  // settles. The timer also covers reading the body, not just the headers.
  const controller = timeoutMs ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(new DOMException(`timed out after ${timeoutMs} ms`, 'TimeoutError')), timeoutMs)
    : undefined;
  try {
    const resp = await fetchImpl(url, { ...init, ...(controller && { signal: controller.signal }) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const today = parseToday(await resp.json());
    if (!today) throw new Error('empty or malformed payload');
    return today;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The build-time load: never throws. Any failure (offline, timeout, non-200,
 * malformed JSON) yields `null` and one warning line, and the page falls back
 * to the empty shell the client script fills in.
 */
export async function loadTodayAtBuild({ url = DATA_URL, fetchImpl = fetch, timeoutMs = BUILD_TIMEOUT_MS, warn = console.warn } = {}) {
  try {
    return await fetchToday({ url, fetchImpl, timeoutMs });
  } catch (err) {
    warn(`[ultimitas] headlines not prerendered, shipping the empty shell: ${err instanceof Error ? err.message : err}`);
    return null;
  }
}
