#!/usr/bin/env node
// tools/shot.mjs — 截取指定页面，用于人工查看：node tools/shot.mjs <相对路径> [desktop|mobile] [输出名]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { startServer } from './serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = process.argv[2] || 'index.html';
const size = process.argv[3] || 'desktop';
const name = process.argv[4] || rel.replace(/[\/]/g, '__').replace(/\.html$/, '');
const outDir = path.join(ROOT, '.verify', 'manual');
fs.mkdirSync(outDir, { recursive: true });
const server = await startServer(parseInt(process.env.SHOT_PORT || '4181', 10), path.join(ROOT, 'docs'));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
try {
  const page = await browser.newPage();
  await page.setViewport(size === 'mobile' ? { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { width: 1440, height: 900, deviceScaleFactor: 1 });
  await page.goto('http://127.0.0.1:' + (process.env.SHOT_PORT || '4181') + '/' + rel, { waitUntil: 'load' });
  await new Promise(function (r) { setTimeout(r, 900); });
  const file = path.join(outDir, name + '-' + size + '.jpg');
  await page.screenshot({ path: file, type: 'jpeg', quality: 80, fullPage: process.env.FULL === '1' });
  console.log(file);
} finally { await browser.close(); server.close(); }
