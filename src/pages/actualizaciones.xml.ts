import type { APIRoute } from 'astro';
import { loadPlan, loadTracking } from '../lib/plan.mjs';
import { timelineEntries } from '../lib/timeline.mjs';
import { FEED_PATH, FEED_TITLE, rssFeed } from '../lib/feed.mjs';

// The homepage's "Últimas actualizaciones" log as RSS 2.0, rendered once at
// build into dist/actualizaciones.xml so readers and aggregators can follow
// new entries. Outside /api/: that path is the datos-abiertos JSON contract.
export const GET: APIRoute = ({ site }) => {
  const body = rssFeed(
    {
      title: FEED_TITLE,
      description: 'Cada avance registrado en el seguimiento del plan de gobierno de Keiko Fujimori, con su tema y su estado.',
      path: '/',
      feedPath: FEED_PATH,
      entries: timelineEntries(loadTracking(), loadPlan()),
    },
    site!,
  );
  return new Response(body, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
};
