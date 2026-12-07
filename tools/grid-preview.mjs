#!/usr/bin/env node
// tools/grid-preview.mjs — 给图片叠加 10% 网格并截图，用于读取主体与地平线的归一化坐标
// 用法：node tools/grid-preview.mjs <图片路径> [输出路径]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const input = path.resolve(process.argv[2] || '');
const output = path.resolve(process.argv[3] || path.join(ROOT, '.cache', 'grid', path.basename(input).replace(/\.[a-z]+$/i, '') + '.jpg'));
if (!fs.existsSync(input)) { console.error('找不到图片: ' + input); process.exit(1); }
fs.mkdirSync(path.dirname(output), { recursive: true });

let lines = '';
for (let i = 1; i < 10; i++) {
  const major = i === 5;
  lines += '<div style="position:absolute;left:' + i * 10 + '%;top:0;bottom:0;width:0;border-left:' + (major ? '2px' : '1px') + ' solid ' + (major ? 'rgba(255,0,80,.9)' : 'rgba(0,255,255,.75)') + '"></div>';
  lines += '<div style="position:absolute;top:' + i * 10 + '%;left:0;right:0;height:0;border-top:' + (major ? '2px' : '1px') + ' solid ' + (major ? 'rgba(255,0,80,.9)' : 'rgba(0,255,255,.75)') + '"></div>';
}
let labels = '';
for (let i = 0; i <= 10; i++) {
  labels += '<span style="position:absolute;left:' + i * 10 + '%;top:2px;transform:translateX(-50%);background:#000;color:#fff;font:bold 12px sans-serif;padding:0 3px">' + i * 10 + '</span>';
  labels += '<span style="position:absolute;top:' + i * 10 + '%;left:2px;transform:translateY(-50%);background:#000;color:#fff;font:bold 12px sans-serif;padding:0 3px">' + i * 10 + '</span>';
}
const html = '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#000}#w{position:relative;width:1000px}#w img{display:block;width:1000px;height:auto}</style><div id="w"><img src="file://' + input + '">' + lines + labels + '</div>';
const tmp = output.replace(/\.jpg$/, '.html');
fs.writeFileSync(tmp, html);
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1000, height: 800 });
  await page.goto('file://' + tmp, { waitUntil: 'load' });
  const el = await page.$('#w');
  await el.screenshot({ path: output, type: 'jpeg', quality: 85 });
  const box = await el.boundingBox();
  console.log('已生成 ' + output + '（显示尺寸 ' + Math.round(box.width) + 'x' + Math.round(box.height) + '）');
} finally { await browser.close(); fs.rmSync(tmp, { force: true }); }
