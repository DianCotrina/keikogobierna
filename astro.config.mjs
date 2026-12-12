import { defineConfig, fontProviders } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';
import { pageLastModified } from './src/lib/freshness.mjs';

// Production origin. Feeds absolute canonical/OG URLs and the sitemap.
// Update this if the production domain changes.
const site = 'https://www.keikogobierna.com';

// <lastmod> only where a dated record backs it; see src/lib/freshness.mjs.
const lastModified = pageLastModified();

// Fonts are fetched from Google Fonts at build time and served from our own
// origin (/_astro/fonts/), so visitors never contact Google and no third-party
// stylesheet blocks first render. The query mirrors the old css2 link exactly:
// same families, weights, styles and the Source Serif 4 optical-size axis
// (browsers apply `font-optical-sizing: auto`, so dropping it would change
// glyph shapes and widths). Besides latin + latin-ext we keep vietnamese (it
// carries combining marks such as U+0303 that appear in the plan data) and
// IBM Plex Mono's symbols2; cyrillic and greek are left out. A subset is only
// downloaded when a page uses one of its characters.
//
// optimizedFallbacks is off on purpose: the metric-adjusted local fallbacks
// would sit right after each face in the font-family list, so glyphs our
// subsets lack (the ↗ → ← arrows) would come from a resized Arial/Courier
// instead of the system font that renders them today.
const google = fontProviders.google();
const optimizedFallbacks = false;
const subsets = ['latin', 'latin-ext', 'vietnamese', 'symbols2'];
const fonts = [
  { provider: google, name: 'Archivo Black', cssVariable: '--ff-archivo-black', weights: [400], styles: ['normal'], subsets, fallbacks: [], optimizedFallbacks },
  { provider: google, name: 'Archivo', cssVariable: '--ff-archivo', weights: [500, 600, 700], styles: ['normal'], subsets, fallbacks: ['sans-serif'], optimizedFallbacks },
  // Two entries under one cssVariable merge into a single family: upright
  // 400/600 plus italic 400 only, as before (no italic 600 face).
  ...[
    { weights: [400, 600], styles: ['normal'] },
    { weights: [400], styles: ['italic'] },
  ].map((variant) => ({
    provider: google,
    name: 'Source Serif 4',
    cssVariable: '--ff-source-serif',
    ...variant,
    subsets,
    fallbacks: ['Georgia', 'serif'],
    optimizedFallbacks,
    options: { experimental: { variableAxis: { opsz: [['8', '60']] } } },
  })),
  { provider: google, name: 'IBM Plex Mono', cssVariable: '--ff-plex-mono', weights: [400, 500, 600], styles: ['normal'], subsets, fallbacks: ['ui-monospace', 'monospace'], optimizedFallbacks },
];

export default defineConfig({
  site,
  output: 'static',
  fonts,
  integrations: [
    sitemap({
      serialize(item) {
        const date = lastModified.get(new URL(item.url).pathname);
        return date ? { ...item, lastmod: date } : item;
      },
    }),
  ],
  server: { port: 3000 },
  vite: { plugins: [tailwindcss()] },
});
