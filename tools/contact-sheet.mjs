#!/usr/bin/env node
// tools/contact-sheet.mjs — 把 src/assets/img 下的图片拼成带说明的联系表，用于人工过一遍图片质量
// 用法：node tools/contact-sheet.mjs [目录相对路径=lessons] [每张表图片数=20]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { parseFrontMatter } from './lib/md.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMG = path.join(ROOT, 'src', 'assets', 'img');
const OUT = path.join(ROOT, '.verify', 'contact');
const sub = process.argv[2] || 'lessons';
const PER = parseInt(process.argv[3] || '20', 10);
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const altById = {};
const lessonsDir = path.join(ROOT, 'content', 'lessons');
for (const st of fs.readdirSync(lessonsDir)) {
  for (const f of fs.readdirSync(path.join(lessonsDir, st)).filter(function (n) { return n.endsWith('.md'); })) {
    const p = parseFrontMatter(fs.readFileSync(path.join(lessonsDir, st, f), 'utf8'));
    altById[f.replace(/\.md$/, '')] = p.meta.imageAlt || '';
  }
}
const creditByFile = {};
const creditDir = path.join(ROOT, 'content', 'credits');
for (const f of fs.readdirSync(creditDir).filter(function (n) { return n.endsWith('.json'); })) {
  for (const c of JSON.parse(fs.readFileSync(path.join(creditDir, f), 'utf8'))) creditByFile[c.file] = c;
}

const dir = path.join(IMG, sub);
const files = fs.readdirSync(dir).filter(function (n) { return /\.(jpe?g|png|webp|svg)$/i.test(n); }).sort();
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });

for (let s = 0; s * PER < files.length; s++) {
  const chunk = files.slice(s * PER, (s + 1) * PER);
  const cells = chunk.map(function (n) {
    const rel = sub + '/' + n;
    const id = n.replace(/\.(jpe?g|png|webp|svg)$/i, '');
    const c = creditByFile[rel];
    const alt = altById[id] || '';
    const fileUrl = 'file://' + path.join(dir, n);
    return '<figure><img src="' + fileUrl + '" alt=""><figcaption><b>' + id + '</b>' + (c ? ' · ' + c.license + ' · ' + (c.author || '') : ' · 自绘') + '<br>' + alt + '</figcaption></figure>';
  }).join('');
  const html = '<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:16px;font:13px/1.4 -apple-system,sans-serif;background:#fff}' +
    '.g{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}figure{margin:0}img{width:100%;height:190px;object-fit:cover;display:block;background:#eee;border:1px solid #ddd}' +
    'figcaption{padding:4px 2px;font-size:12px;color:#333}b{color:#000}</style><div class="g">' + cells + '</div>';
  const htmlFile = path.join(OUT, sub + '-' + (s + 1) + '.html');
  fs.writeFileSync(htmlFile, html);
  await page.goto('file://' + htmlFile, { waitUntil: 'load' });
  await page.evaluate(function () { return Promise.all(Array.from(document.images).map(function (im) { return im.complete ? null : new Promise(function (r) { im.onload = r; im.onerror = r; }); })); });
  const outFile = path.join(OUT, sub + '-' + (s + 1) + '.jpg');
  await page.screenshot({ path: outFile, fullPage: true, type: 'jpeg', quality: 80 });
  console.log(outFile + '（' + chunk.length + ' 张）');
}
await browser.close();
