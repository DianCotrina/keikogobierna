import {
  CLASSES, COLLECTED_PREFIX, COLLECTED_SUFFIX, DATA_URL, collectedAt, dateLine, fetchToday,
  filterLabel, filterOptions, isNewer, limaDay,
} from '../../lib/ultimitas.mjs';

// What parseToday() hands back, per article (see src/lib/ultimitas.mjs).
interface Article {
  title: string;
  summary: string;
  source: string;
  meta: string;
  href: string;
  linkText: string;
}

// Third-party text: build every node with textContent — never innerHTML.
// Mirrors the prerendered card in Ultimitas.astro node for node.
function card(article: Article): HTMLElement {
  const el = document.createElement('article');
  el.className = CLASSES.card;
  el.dataset.source = article.source;

  const head = document.createElement('div');
  head.className = CLASSES.head;
  const meta = document.createElement('p');
  meta.className = CLASSES.meta;
  meta.textContent = article.meta;
  const chip = document.createElement('span');
  chip.className = CLASSES.source;
  chip.textContent = article.source;
  head.append(meta, chip);
  el.append(head);

  const title = document.createElement('h2');
  title.className = CLASSES.title;
  title.textContent = article.title;
  el.append(title);

  if (article.summary) {
    const summary = document.createElement('p');
    summary.className = CLASSES.summary;
    summary.textContent = article.summary;
    el.append(summary);
  }

  if (article.href) {
    const linkWrap = document.createElement('p');
    linkWrap.className = CLASSES.linkWrap;
    const link = document.createElement('a');
    link.href = article.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.className = CLASSES.link;
    link.textContent = article.linkText;
    linkWrap.append(link);
    el.append(linkWrap);
  }

  return el;
}

function applyFilter(list: HTMLElement, emptyEl: HTMLElement, filter: string): void {
  let visible = 0;
  for (const el of list.querySelectorAll<HTMLElement>('.ultimitas-card')) {
    const show = filter === 'all' || el.dataset.source === filter;
    el.hidden = !show;
    if (show) visible += 1;
  }
  emptyEl.textContent = `Sin titulares de ${filter} este día.`;
  emptyEl.classList.toggle('hidden', filter === 'all' || visible > 0);
}

// Rebuilt rather than appended to: the build may already have drawn the same
// chips, without handlers. Same markup, so swapping them moves nothing.
function renderFilters(bar: HTMLElement, list: HTMLElement, emptyEl: HTMLElement, sources: string[]): void {
  const options: string[] = filterOptions(sources);
  const buttons = options.map((option) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = CLASSES.filter;
    btn.textContent = filterLabel(option);
    btn.setAttribute('aria-pressed', String(option === 'all'));
    btn.addEventListener('click', () => {
      for (const other of bar.querySelectorAll('button')) other.setAttribute('aria-pressed', 'false');
      btn.setAttribute('aria-pressed', 'true');
      applyFilter(list, emptyEl, option);
    });
    return btn;
  });
  bar.replaceChildren(...buttons);
  bar.hidden = buttons.length === 0;
}

// Outlets of the cards on the page, in order of first appearance.
function shownSources(list: HTMLElement): string[] {
  return [...new Set([...list.querySelectorAll<HTMLElement>('.ultimitas-card')].map((el) => el.dataset.source ?? ''))];
}

function renderCollected(el: HTMLElement, generated: string | null): void {
  const collected = collectedAt(generated);
  if (!collected) {
    el.replaceChildren();
    el.hidden = true;
    return;
  }
  const time = document.createElement('time');
  time.dateTime = collected.datetime;
  time.textContent = collected.text;
  el.replaceChildren(COLLECTED_PREFIX, time, COLLECTED_SUFFIX);
  el.hidden = false;
}

async function load(): Promise<void> {
  const list = document.getElementById('ultimitas-list');
  const dateEl = document.getElementById('ultimitas-date');
  const collectedEl = document.getElementById('ultimitas-collected');
  const errorEl = document.getElementById('ultimitas-error');
  const filtersEl = document.getElementById('ultimitas-filters');
  const filterEmptyEl = document.getElementById('ultimitas-filter-empty');
  if (!list || !dateEl || !collectedEl || !errorEl || !filtersEl || !filterEmptyEl) return;

  const prerendered = list.querySelector('.ultimitas-card') !== null;

  try {
    const data = await fetchToday({ url: DATA_URL, init: { cache: 'no-cache' } });
    // An unchanged (or older, from a lagging CDN) payload keeps the build's
    // cards: replacing identical nodes would only replay their entrance.
    if (!prerendered || isNewer(data.generated, list.dataset.generated)) {
      list.replaceChildren(...data.articles.map(card));
      list.dataset.day = data.date;
      if (data.generated) list.dataset.generated = data.generated;
      else delete list.dataset.generated;
      renderCollected(collectedEl, data.generated);
    }
    // The build judged "today" by the collection day; the reader's today wins now.
    if (list.dataset.day) dateEl.textContent = dateLine(list.dataset.day, limaDay());
    renderFilters(filtersEl, list, filterEmptyEl, shownSources(list));
  } catch (err) {
    console.error('ultimitas:', err);
    // Prerendered headlines stay: the "recopilados" line already says how old
    // they are. Only the empty shell falls back to the error card.
    if (prerendered) {
      renderFilters(filtersEl, list, filterEmptyEl, shownSources(list));
      return;
    }
    dateEl.textContent = 'Ultimitas';
    list.classList.add('hidden');
    errorEl.classList.remove('hidden');
  }
}

load();
