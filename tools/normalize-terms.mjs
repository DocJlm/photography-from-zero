#!/usr/bin/env node
// tools/normalize-terms.mjs — 统一术语英文写法：把「中文（english term）」统一成首字母大写（缩写保持全大写）
// 用法：node tools/normalize-terms.mjs [阶段id ...]          只报告，不改文件
//       node tools/normalize-terms.mjs --write [阶段id ...]  改写文件
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'content', 'lessons');
const argv = process.argv.slice(2);
const WRITE = argv.indexOf('--write') >= 0;
const only = argv.filter(function (a) { return a.indexOf('--') !== 0; });

const UPPER = new Set(['raw', 'jpeg', 'jpg', 'heif', 'iso', 'hdr', 'dng', 'led', 'ttl', 'hss', 'uhd', 'oled', 'cpl', 'fps', 'aps', 'usb', 'sd', 'af', 'ai', 'nd', 'uv', 'ev', 'lr', 'ps']);
const SMALL = new Set(['of', 'the', 'and', 'in', 'to', 'for', 'a', 'an', 'on', 'with', 'vs']);

function titleCase(s) {
  return s.split(' ').map(function (w, i) {
    if (UPPER.has(w)) return w.toUpperCase();
    if (i > 0 && SMALL.has(w)) return w;
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join(' ');
}

const RE = /（([a-z]{3,}(?: [a-z]{2,})*)）/g;
let files = 0; let changes = 0;
const seen = new Map();

const stageDirs = fs.readdirSync(DIR, { withFileTypes: true }).filter(function (d) { return d.isDirectory(); }).map(function (d) { return d.name; }).filter(function (n) { return !only.length || only.indexOf(n) >= 0; });
const gearDir = path.join(ROOT, 'content', 'gear');
const GEAR = argv.indexOf('--gear') >= 0 || only.indexOf('gear') >= 0;
if (GEAR && fs.existsSync(gearDir)) stageDirs.push('gear');
for (const stage of stageDirs) {
  const base = stage === 'gear' ? gearDir : path.join(DIR, stage);
  for (const f of fs.readdirSync(base).filter(function (n) { return n.endsWith('.md'); })) {
    const file = path.join(base, f);
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    let fenced = false; let n = 0;
    const out = lines.map(function (line) {
      if (/^```/.test(line.trim())) { fenced = !fenced; return line; }
      if (fenced) return line;
      return line.replace(RE, function (m, term) {
        const next = titleCase(term);
        if (next === term) return m;
        n++;
        seen.set(term + ' → ' + next, (seen.get(term + ' → ' + next) || 0) + 1);
        return '（' + next + '）';
      });
    });
    if (n) {
      files++; changes += n;
      if (WRITE) fs.writeFileSync(file, out.join('\n'));
    }
  }
}
for (const [k, v] of seen) console.log('  ' + k + ' ×' + v);
console.log((WRITE ? '已改写 ' : '可改写 ') + files + ' 篇，共 ' + changes + ' 处。' + (WRITE ? '' : '（加 --write 才会改写）'));
