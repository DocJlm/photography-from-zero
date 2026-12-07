#!/usr/bin/env node
// tools/lighthouse.mjs — 用 Lighthouse 检查性能与可访问性
// 用法：node tools/lighthouse.mjs [路径 ...] [--desktop]   （默认按手机端模拟，检查更严格）
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');
const OUT = path.join(ROOT, '.verify', 'lighthouse');
const PORT = parseInt(process.env.LH_PORT || '4190', 10);
const BASE = 'http://127.0.0.1:' + PORT;
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BIN = path.join(ROOT, 'node_modules', '.bin', 'lighthouse');

const argv = process.argv.slice(2);
const DESKTOP = argv.indexOf('--desktop') >= 0;
const paths = argv.filter(function (a) { return a.indexOf('--') !== 0; });
const PATHS = paths.length ? paths : [
  '/', '/courses.html', '/stages/focus.html', '/lessons/focus/depth-of-field.html',
  '/lessons/basics/what-is-photography.html', '/gear/gear-cameras.html',
  '/tools/exposure.html', '/tools/focal.html', '/tools/framing.html',
  '/progress.html', '/credits.html'
];

function run(url, outFile) {
  return new Promise(function (resolve) {
    const args = [url, '--output=json', '--output-path=' + outFile,
      '--only-categories=performance,accessibility,best-practices,seo',
      '--chrome-flags=--headless=new --no-sandbox --disable-gpu --disable-dev-shm-usage',
      '--quiet', '--no-enable-error-reporting'];
    if (DESKTOP) args.push('--preset=desktop');
    const child = spawn(BIN, args, { env: Object.assign({}, process.env, { CHROME_PATH: CHROME }), stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    child.stdout.on('data', function (d) { log += d; });
    child.stderr.on('data', function (d) { log += d; });
    child.on('close', function (code) { resolve({ code: code, log: log }); });
  });
}

function score(cat) {
  if (!cat || typeof cat.score !== 'number') return null;
  return Math.round(cat.score * 100);
}

function failing(cat) {
  const out = [];
  if (!cat || !cat.auditRefs) return out;
  for (const ref of cat.auditRefs) {
    const a = ref.audit;
    if (!a) continue;
    if (a.score === null || a.score === undefined) continue;
    if (a.scoreDisplayMode === 'informative' || a.scoreDisplayMode === 'notApplicable' || a.scoreDisplayMode === 'manual') continue;
    if (a.score < 0.9) out.push({ id: a.id, title: a.title, score: Math.round(a.score * 100), value: a.displayValue || '' });
  }
  return out;
}

const server = await startServer(PORT, DOCS);
fs.mkdirSync(OUT, { recursive: true });
const results = [];
for (const p of PATHS) {
  const slug = (p === '/' ? 'home' : p.replace(/^\//, '').replace(/[\/\.]/g, '_')) + (DESKTOP ? '-desktop' : '-mobile');
  const outFile = path.join(OUT, slug + '.json');
  const r = await run(BASE + p, outFile);
  if (r.code !== 0 || !fs.existsSync(outFile)) {
    results.push({ path: p, error: 'Lighthouse 运行失败（退出码 ' + r.code + '）', log: r.log.slice(-600) });
    continue;
  }
  const lhr = JSON.parse(fs.readFileSync(outFile, 'utf8'));
  const cats = lhr.categories || {};
  results.push({
    path: p,
    performance: score(cats.performance),
    accessibility: score(cats.accessibility),
    bestPractices: score(cats['best-practices']),
    seo: score(cats.seo),
    failing: {
      performance: failing(cats.performance),
      accessibility: failing(cats.accessibility),
      bestPractices: failing(cats['best-practices']),
      seo: failing(cats.seo)
    },
    metrics: {
      fcp: (lhr.audits['first-contentful-paint'] || {}).displayValue || '',
      lcp: (lhr.audits['largest-contentful-paint'] || {}).displayValue || '',
      tbt: (lhr.audits['total-blocking-time'] || {}).displayValue || '',
      cls: (lhr.audits['cumulative-layout-shift'] || {}).displayValue || ''
    }
  });
  console.log(p + '  性能 ' + results[results.length - 1].performance + '  可访问性 ' + results[results.length - 1].accessibility + '  最佳实践 ' + results[results.length - 1].bestPractices + '  SEO ' + results[results.length - 1].seo);
}
server.close();

const summary = { formFactor: DESKTOP ? 'desktop' : 'mobile', date: new Date().toISOString(), results: results };
fs.writeFileSync(path.join(ROOT, '.verify', DESKTOP ? 'lighthouse-desktop.json' : 'lighthouse-mobile.json'), JSON.stringify(summary, null, 2));

let bad = 0;
for (const r of results) {
  if (r.error) { bad++; console.log('失败：' + r.path + ' ' + r.error); continue; }
  if (r.performance === null || r.performance < 90 || r.accessibility === null || r.accessibility < 90) bad++;
  for (const key of ['performance', 'accessibility']) {
    for (const f of r.failing[key]) console.log('  [' + key + '] ' + r.path + ' → ' + f.id + '（' + f.score + '）' + f.title + (f.value ? ' ' + f.value : ''));
  }
}
console.log(bad ? '有 ' + bad + ' 个页面未达标（性能或可访问性低于 90）' : '全部页面性能与可访问性均不低于 90');
process.exit(bad ? 1 : 0);
