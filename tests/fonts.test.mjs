import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Fonts are self-hosted through Astro's `fonts` config. Their generated family
// names carry a hash, so a stylesheet that names a family literally silently
// falls back to a system font, and a Google link would bring back the
// third-party request this setup removed.

function sources(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(css|astro)$/.test(name) ? [path] : [];
  });
}

test('no page source links to Google Fonts', () => {
  for (const file of sources('src')) {
    assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(readFileSync(file, 'utf8')), `${file} references Google Fonts`);
  }
});

test('stylesheets reach font families through the tokens, never by name', () => {
  const literal = /font-family\s*[:=]\s*["']?[^;"'}]*\b(Archivo|IBM Plex Mono|Source Serif)/;
  for (const file of sources('src')) {
    assert.ok(!literal.test(readFileSync(file, 'utf8')), `${file} names a font family literally`);
  }
});

test('every configured family is rendered by the layout', () => {
  const config = readFileSync('astro.config.mjs', 'utf8');
  const base = readFileSync('src/layouts/Base.astro', 'utf8');
  const variables = new Set(config.match(/--ff-[a-z-]+/g));
  assert.ok(variables.size >= 4);
  for (const variable of variables) {
    assert.ok(base.includes(`<Font cssVariable="${variable}"`), `Base.astro does not render ${variable}`);
  }
});
