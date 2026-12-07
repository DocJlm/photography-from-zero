#!/usr/bin/env node
// tools/balance-quiz.mjs — 打乱测验选项顺序，让正确答案分散到不同位置（只改选项顺序，不改文字）
// 用法：node tools/balance-quiz.mjs [阶段id ...]          只报告，不改文件
//       node tools/balance-quiz.mjs --write [阶段id ...]  改写文件
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'content', 'lessons');
const argv = process.argv.slice(2);
const WRITE = argv.indexOf('--write') >= 0;
const only = argv.filter(function (a) { return a.indexOf('--') !== 0; });

function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function measure(quiz) {
  const c = {};
  quiz.forEach(function (q) { c[q.answer] = (c[q.answer] || 0) + 1; });
  const keys = Object.keys(c);
  return { distinct: keys.length, most: keys.length ? Math.max.apply(null, keys.map(function (k) { return c[k]; })) : 0 };
}

function ok(quiz) {
  const m = measure(quiz);
  return quiz.length < 3 || (m.distinct >= 3 && m.most <= Math.ceil(quiz.length / 2));
}

function arrange(quiz, seed) {
  return quiz.map(function (q, i) {
    const n = q.options.length;
    const target = (i + seed) % n;
    if (q.answer === target) return q;
    const rest = q.options.filter(function (_, k) { return k !== q.answer; });
    const opts = [];
    let r = 0;
    for (let k = 0; k < n; k++) opts.push(k === target ? q.options[q.answer] : rest[r++]);
    return Object.assign({}, q, { options: opts, answer: target });
  });
}

function serialize(quiz) {
  return '[\n' + quiz.map(function (q) { return '  ' + JSON.stringify(q); }).join(',\n') + '\n]';
}

const letterRe = /选项\s*[A-D]|选\s*[A-D]\b|[（(][A-D][)）]|第\s*[一二三四]\s*[个项]/;
let touched = 0; let skipped = 0; let candidates = 0;
const stageDirs = fs.readdirSync(DIR, { withFileTypes: true }).filter(function (d) { return d.isDirectory(); }).map(function (d) { return d.name; }).filter(function (n) { return !only.length || only.indexOf(n) >= 0; });

for (const stage of stageDirs) {
  const files = fs.readdirSync(path.join(DIR, stage)).filter(function (f) { return f.endsWith('.md'); });
  for (const f of files) {
    const file = path.join(DIR, stage, f);
    const text = fs.readFileSync(file, 'utf8');
    const m = /```quiz\s*\n([\s\S]*?)```/.exec(text);
    if (!m) continue;
    let quiz;
    try { quiz = JSON.parse(m[1]); } catch (e) { console.log('跳过（测验 JSON 解析失败）：' + stage + '/' + f); skipped++; continue; }
    if (!Array.isArray(quiz) || !quiz.length) continue;
    if (ok(quiz)) continue;
    if (quiz.some(function (q) { return letterRe.test(String(q.explain || '')) || letterRe.test(String(q.q || '')); })) {
      console.log('跳过（题干或解释里引用了选项位置）：' + stage + '/' + f);
      skipped++;
      continue;
    }
    const base = hash(stage + '/' + f);
    let best = null;
    for (let s = 0; s < 12; s++) {
      const cand = arrange(quiz, (base + s) % 97);
      const mm = measure(cand);
      const good = ok(cand) ? 1 : 0;
      const score = good * 1000 + mm.distinct * 10 - mm.most;
      if (!best || score > best.score) best = { quiz: cand, score: score };
      if (good && mm.distinct >= Math.min(quiz.length, 4)) break;
    }
    candidates++;
    const before = measure(quiz);
    const after = measure(best.quiz);
    console.log((WRITE ? '已改写 ' : '可改写 ') + stage + '/' + f + '：答案位置 ' + before.distinct + ' 种 → ' + after.distinct + ' 种，最多同位 ' + before.most + ' → ' + after.most);
    if (WRITE) {
      const next = text.slice(0, m.index) + '```quiz\n' + serialize(best.quiz) + '\n```' + text.slice(m.index + m[0].length);
      fs.writeFileSync(file, next);
      touched++;
    }
  }
}
console.log(WRITE ? '共改写 ' + touched + ' 篇，跳过 ' + skipped + ' 篇。' : '共发现 ' + candidates + ' 篇需要处理，其中 ' + skipped + ' 篇需要人工处理（加 --write 才会改写）。');
