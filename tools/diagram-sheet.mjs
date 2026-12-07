#!/usr/bin/env node
// tools/diagram-sheet.mjs — 把课文里自绘的 ```svg 示意图拼成联系表，人工过一遍有没有错位或被裁切
// 用法：node tools/diagram-sheet.mjs [每张表数量=12]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '.verify', 'contact');
const PER = parseInt(process.argv[2] || '12', 10);
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const items = [];
const dir = path.join(ROOT, 'content', 'lessons');
for (const st of fs.readdirSync(dir)) {
  for (const f of fs.readdirSync(path.join(dir, st)).filter(function (n) { return n.endsWith('.md'); }).sort()) {
    const text = fs.readFileSync(path.join(dir, st, f), 'utf8');
    const re = /```svg\s*\n([\s\S]*?)```/g;
    let m; let i = 0;
    while ((m = re.exec(text))) { i++; items.push({ id: st + '/' + f.replace(/\.md$/, '') + ' #' + i, svg: m[1] }); }
  }
}

fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });
for (let s = 0; s * PER < items.length; s++) {
  const chunk = items.slice(s * PER, (s + 1) * PER);
  const cells = chunk.map(function (it) {
    return '<figure><div class="box">' + it.svg + '</div><figcaption>' + it.id + '</figcaption></figure>';
  }).join('');
  const html = '<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:16px;font:13px/1.4 -apple-system,sans-serif;background:#fff;color:#111}' +
    '.g{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}figure{margin:0}.box{border:1px solid #ccc;padding:6px;background:#fff;overflow:hidden}' +
    '.box svg{display:block;width:100%;height:auto}figcaption{padding:4px 2px;font-size:12px;color:#333}</style><div class="g">' + cells + '</div>';
  const htmlFile = path.join(OUT, 'diagrams-' + (s + 1) + '.html');
  fs.writeFileSync(htmlFile, html);
  await page.goto('file://' + htmlFile, { waitUntil: 'load' });
  const outFile = path.join(OUT, 'diagrams-' + (s + 1) + '.jpg');
  await page.screenshot({ path: outFile, fullPage: true, type: 'jpeg', quality: 82 });
  console.log(outFile + '（' + chunk.length + ' 张）');
}
await browser.close();
console.log('共 ' + items.length + ' 张示意图。');
