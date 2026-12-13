// Guards the offline cache: every file the site needs must be listed in sw.js,
// and every listed file must exist. Run after adding or renaming files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const sw = readFileSync(join(root, 'sw.js'), 'utf8');
const listed = [...sw.matchAll(/^\s+'([^']+)',$/gm)].map((m) => m[1]).filter((f) => f !== './');

function walk(dir) {
  return readdirSync(join(root, dir)).flatMap((f) => {
    const p = join(dir, f);
    return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
  });
}

test('every listed file exists', () => {
  for (const f of listed) assert.ok(existsSync(join(root, f)), `missing: ${f}`);
});

test('every site file is cached for offline use', () => {
  const needed = [
    'index.html',
    'manifest.webmanifest',
    ...walk('js'),
    ...walk('css'),
    ...walk('icons'),
    'vendor/tone.js',
  ];
  for (const f of needed) assert.ok(listed.includes(f), `not in sw.js FILES: ${f}`);
});

test('paths are relative (GitHub Pages serves from /<repo>/)', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((u) => !u.startsWith('http'));
  for (const u of urls) assert.ok(!u.startsWith('/'), `absolute path in index.html: ${u}`);
  for (const f of listed) assert.ok(!f.startsWith('/'), `absolute path in sw.js: ${f}`);
  const manifest = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.start_url, './');
  for (const i of manifest.icons) assert.ok(!i.src.startsWith('/') && existsSync(join(root, i.src)));
});
