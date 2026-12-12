#!/usr/bin/env node
// Production build: bundles src/main.js (+ three.js and every lazily imported module) into one minified ES module,
// and copies the static files into dist/. Development needs no build: serve the folder and open index.html.
//
//   npm run build            -> dist/index.html, dist/game.js, dist/css, dist/assets, dist/manifest.webmanifest
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

// Resolve the import-map specifiers used in development.
const threeAlias = {
  name: 'three-alias',
  setup(build) {
    build.onResolve({ filter: /^three$/ }, () => ({ path: path.join(ROOT, 'vendor/three/build/three.module.js') }));
    build.onResolve({ filter: /^three\/addons\// }, (a) => ({ path: path.join(ROOT, 'vendor/three/examples/jsm', a.path.slice('three/addons/'.length)) }));
  },
};

const result = await esbuild.build({
  entryPoints: [path.join(ROOT, 'src/main.js')],
  outfile: path.join(DIST, 'game.js'),
  bundle: true,
  format: 'esm',
  minify: true,
  sourcemap: false,
  target: ['safari15', 'chrome100'],
  legalComments: 'eof',
  plugins: [threeAlias],
  metafile: true,
  logLevel: 'warning',
});

// index.html: drop the import map, point at the bundle.
let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
html = html.replace(/\s*<script type="importmap">[\s\S]*?<\/script>/, '');
html = html.replace('<script type="module" src="src/main.js"></script>', '<script type="module" src="game.js"></script>');
fs.writeFileSync(path.join(DIST, 'index.html'), html);

const copy = (rel) => {
  const src = path.join(ROOT, rel);
  if (fs.existsSync(src)) fs.cpSync(src, path.join(DIST, rel), { recursive: true });
};
['css', 'assets', 'manifest.webmanifest'].forEach(copy);
fs.cpSync(path.join(ROOT, 'vendor/three/LICENSE'), path.join(DIST, 'THREE-LICENSE.txt'));

const kb = (f) => (fs.statSync(f).size / 1024).toFixed(0) + ' KB';
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : files.push(p); } })(DIST);
console.log(`dist: ${files.length} files; game.js ${kb(path.join(DIST, 'game.js'))}`);
if (result.warnings.length) console.log(`${result.warnings.length} warnings`);
