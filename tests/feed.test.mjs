import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { loadPlan, loadTracking } from '../src/lib/plan.mjs';
import { timelineEntries } from '../src/lib/timeline.mjs';
import { escapeXml, rfc822Date, rssFeed, FEED_PATH } from '../src/lib/feed.mjs';

const SITE = 'https://www.keikogobierna.com';

// Node has no XML parser; Python's is strict about well-formedness, and CI
// already needs python3 for `npm run validate`. Returns the parsed feed as JSON.
const PARSE = `
import json, sys, xml.etree.ElementTree as ET
root = ET.fromstring(sys.stdin.buffer.read())
ch = root.find('channel')
atom = '{http://www.w3.org/2005/Atom}link'
print(json.dumps({
  'tag': root.tag, 'version': root.get('version'),
  'channel': {c.tag: c.text for c in ch if c.tag != 'item' and c.tag != atom},
  'self': ch.find(atom).attrib,
  'items': [{c.tag: c.text for c in it} | {'permalink': it.find('guid').get('isPermaLink')} for it in ch.findall('item')],
}))
`;

function parse(xml) {
  return JSON.parse(execFileSync('python3', ['-I', '-c', PARSE], { input: xml, encoding: 'utf8' }));
}

const feedOf = (entries) => rssFeed({ title: 'T', description: 'D', path: '/', feedPath: FEED_PATH, entries }, SITE);

const RFC822 = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} 12:00:00 -0500$/;

test('the committed log becomes a well-formed RSS 2.0 feed, one item per entry', () => {
  const tracking = loadTracking();
  const entries = timelineEntries(tracking, loadPlan());
  const feed = parse(feedOf(entries));

  assert.equal(feed.tag, 'rss');
  assert.equal(feed.version, '2.0');
  assert.equal(feed.channel.language, 'es-PE');
  assert.equal(feed.channel.link, `${SITE}/`);
  assert.equal(feed.self.href, `${SITE}/actualizaciones.xml`);
  assert.equal(feed.self.rel, 'self');
  assert.equal(feed.items.length, tracking.log.length);

  const guids = feed.items.map((item) => item.guid);
  assert.equal(new Set(guids).size, guids.length, 'guids must be unique');

  let previous = Infinity;
  for (const item of feed.items) {
    assert.ok(item.link.startsWith(`${SITE}/`), `${item.link} is not absolute on the site`);
    assert.doesNotThrow(() => new URL(item.link));
    assert.equal(item.permalink, 'false');
    assert.match(item.pubDate, RFC822);
    const time = Date.parse(item.pubDate);
    assert.ok(!Number.isNaN(time), `${item.pubDate} does not parse`);
    assert.ok(time <= previous, 'items must be newest first');
    previous = time;
    assert.ok(item.title && item.description, 'every item needs a title and a description');
  }
  assert.equal(feed.channel.lastBuildDate, feed.items[0].pubDate, 'lastBuildDate is the newest entry, not the clock');
});

test('the same log always renders the same bytes', () => {
  const entries = timelineEntries(loadTracking(), loadPlan());
  assert.equal(feedOf(entries), feedOf(entries));
});

test('dates are stamped at noon in Lima and keep their calendar day', () => {
  assert.equal(rfc822Date('2026-08-18'), 'Tue, 18 Aug 2026 12:00:00 -0500');
  assert.equal(new Date(Date.parse(rfc822Date('2026-12-31'))).toISOString(), '2026-12-31T17:00:00.000Z');
  assert.throws(() => rfc822Date('2026-02-30'));
  assert.throws(() => rfc822Date('18/08/2026'));
});

test('ampersands, angle brackets and quotes are escaped in every field', () => {
  assert.equal(escapeXml(`a & b < c > d "e" 'f'`), 'a &amp; b &lt; c &gt; d &quot;e&quot; &apos;f&apos;');

  const nasty = `Ley N.º 32000 & "Compras a MYPErú" <b>'ya'</b>`;
  const xml = rssFeed({
    title: 'A & B', description: '<x>', path: '/', feedPath: FEED_PATH,
    entries: [{
      id: '2026-08-18-t2-1.P22', date: '2026-08-18', status: 'in_progress', item: 't2-1.P22',
      text: nasty, topicName: 'Agua & "saneamiento"', href: '/temas/agua/#t2-1.P22',
    }],
  }, SITE);
  assert.ok(!xml.includes(nasty), 'raw text must not reach the document');
  const feed = parse(xml);
  assert.equal(feed.channel.title, 'A & B');
  assert.equal(feed.channel.description, '<x>');
  assert.equal(feed.items[0].description, nasty);
  assert.equal(feed.items[0].title, 'Agua & "saneamiento": En progreso');
  assert.equal(feed.items[0].link, `${SITE}/temas/agua/#t2-1.P22`);
});

test('an entry with no topic falls back to its item id and the homepage', () => {
  const feed = parse(feedOf([
    { id: 'x', date: '2026-09-01', status: 'fulfilled', item: 't9-9.P01', text: 'c', topicName: null, href: null },
  ]));
  assert.equal(feed.items[0].title, 't9-9.P01: Cumplida');
  assert.equal(feed.items[0].link, `${SITE}/`);
});

test('an empty log still yields a valid channel, without lastBuildDate', () => {
  const feed = parse(feedOf([]));
  assert.equal(feed.items.length, 0);
  assert.equal(feed.channel.lastBuildDate, undefined);
});
