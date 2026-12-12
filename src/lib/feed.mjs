/**
 * The tracking log as an RSS 2.0 feed. Pure: the endpoint hands in the rows
 * from `timelineEntries` and gets back the document, so the same input always
 * yields the same bytes.
 */
import { canonicalUrl } from './seo.mjs';
import { statusMeta } from './statuses.mjs';

/**
 * Log dates are date-only and belong to Peru, which keeps UTC−5 all year. Each
 * one is stamped at noon Lima time: far enough from midnight that no reader's
 * timezone moves the entry to another calendar day.
 */
export const FEED_TIME_LIMA = '12:00:00 -0500';

/** Where the feed is served, and the name readers and `<link rel="alternate">` show for it. */
export const FEED_PATH = '/actualizaciones.xml';
export const FEED_TITLE = 'keikogobierna: últimas actualizaciones';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

/** Escapes text for use in XML content and attribute values. */
export function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

/**
 * `YYYY-MM-DD` as an RFC 822 date at noon in Lima, e.g. `Tue, 18 Aug 2026 12:00:00 -0500`.
 * @param {string} date
 */
export function rfc822Date(date) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new Error(`Not a YYYY-MM-DD date: ${date}`);
  const [, y, m, d] = match.map(Number);
  // The weekday is the calendar date's own, so computing it in UTC is exact.
  const day = new Date(Date.UTC(y, m - 1, d));
  if (day.getUTCMonth() !== m - 1) throw new Error(`Not a calendar date: ${date}`);
  return `${DAYS[day.getUTCDay()]}, ${match[3]} ${MONTHS[m - 1]} ${match[1]} ${FEED_TIME_LIMA}`;
}

/** A site path, fragment included, as an absolute canonical URL. */
function absoluteLink(href, site) {
  const [path, fragment] = href.split('#');
  return canonicalUrl(path, site) + (fragment === undefined ? '' : `#${fragment}`);
}

/**
 * @param {{ title: string, description: string, path: string, feedPath: string,
 *   entries: { id: string, date: string, status: string, item: string, text: string,
 *     topicName: string | null, href: string | null }[] }} feed
 *   `entries` newest first, as `timelineEntries` returns them.
 * @param {string | URL} site
 */
export function rssFeed({ title, description, path, feedPath, entries }, site) {
  const channelLink = absoluteLink(path, site);
  const items = entries.map((entry) => {
    const heading = `${entry.topicName ?? entry.item}: ${statusMeta(entry.status).label}`;
    const link = entry.href ? absoluteLink(entry.href, site) : channelLink;
    return [
      '    <item>',
      `      <title>${escapeXml(heading)}</title>`,
      `      <link>${escapeXml(link)}</link>`,
      `      <description>${escapeXml(entry.text)}</description>`,
      `      <guid isPermaLink="false">${escapeXml(entry.id)}</guid>`,
      `      <pubDate>${rfc822Date(entry.date)}</pubDate>`,
      '    </item>',
    ].join('\n');
  });
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escapeXml(title)}</title>`,
    `    <link>${escapeXml(channelLink)}</link>`,
    `    <description>${escapeXml(description)}</description>`,
    '    <language>es-PE</language>',
    // The newest entry, not the build clock: rebuilding the same log must not
    // tell every reader that something changed.
    ...(entries.length > 0 ? [`    <lastBuildDate>${rfc822Date(entries[0].date)}</lastBuildDate>`] : []),
    `    <atom:link href="${escapeXml(absoluteLink(feedPath, site))}" rel="self" type="application/rss+xml" />`,
    ...items,
    '  </channel>',
    '</rss>',
  ];
  return `${lines.join('\n')}\n`;
}
