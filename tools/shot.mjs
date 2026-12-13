#!/usr/bin/env node
// Deterministic screenshot harness for Bullies Royale (headless Chromium + SwiftShader WebGL2).
//
//   node tools/shot.mjs --times 3,12,20,30 --out /tmp/shots [--params "cam=ring&noui=1"] [--size 852x393] [--dpr 1]
//                       [--label city] [--timeout 180] [--wait 1500] [--tap x,y[,delayMs][;x,y[,delayMs]...]]
//
// Each capture loads index.html?time=T&freeze=1&fixeddpr=1&shot=1&<params>, waits for body[data-ready=1],
// then saves <out>/<label>-t<T>.png and prints one JSON line per capture with stats, module status,
// console errors and page errors. Default size = iPhone 15 Pro landscape CSS viewport (852x393).
// --tap: after the page settles, tap each CSS-pixel point in order (touch -> pointer events, like a phone), waiting
// delayMs (default 600) after each, then capture — e.g. --tap 426,200 (title -> intro), --tap "120,215;300,150".
// The scene clock stays frozen (freeze=1); only the DOM/UI reacts.
// Other handy sizes: 932x430 (Pro Max), 667x375 (SE), 393x852 (portrait check).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : '1']);
  return acc;
}, []));
const times = (args.times || '0').split(',').map(Number);
const out = path.resolve(args.out || '/tmp/br-shots');
const [W, H] = (args.size || '852x393').split('x').map(Number);
const dpr = Number(args.dpr || 1);
const label = args.label || 'shot';
const extra = args.params || '';
const timeout = Number(args.timeout || 180) * 1000;
const settle = Number(args.wait || 1200);
const taps = (args.tap && args.tap !== '1' ? args.tap.split(';') : []).map((p) => p.split(',').map(Number)).filter((p) => p.length >= 2 && p.every(Number.isFinite));
fs.mkdirSync(out, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true });
let failures = 0;
for (const T of times) {
  const page = await context.newPage();
  const logs = [];
  const NOISE = /GL Driver Message|KHR_parallel_shader_compile|GPU stall due to ReadPixels/;
  page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !NOISE.test(m.text())) logs.push(`${m.type()}: ${m.text()}`.slice(0, 400)); });
  page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`.slice(0, 400)));
  const url = `http://127.0.0.1:${port}/index.html?time=${T}&freeze=1&fixeddpr=1&shot=1${extra ? '&' + extra : ''}`;
  const t0 = Date.now();
  let ok = true;
  try {
    await page.goto(url, { waitUntil: 'load', timeout });
    await page.waitForSelector('body[data-ready="1"]', { timeout });
    await page.waitForTimeout(settle);
    for (const [x, y, ms = 600] of taps) { await page.touchscreen.tap(x, y); await page.waitForTimeout(ms); }
  } catch (e) { ok = false; logs.push('harness: ' + e.message.split('\n')[0]); failures++; }
  const file = path.join(out, `${label}-t${String(T).padStart(3, '0')}.png`);
  await page.screenshot({ path: file }).catch((e) => logs.push('screenshot: ' + e.message));
  const info = await page.evaluate(() => ({ stats: window.__BR?.stats?.(), modules: window.__BR?.modules, errors: window.__BR?.errors })).catch(() => ({}));
  console.log(JSON.stringify({ file, T, ok, loadMs: Date.now() - t0, ...info, logs }));
  await page.close();
}
await browser.close();
server.close();
process.exit(failures ? 1 : 0);
