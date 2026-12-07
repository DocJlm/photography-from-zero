#!/usr/bin/env node
// tools/credits.mjs — 由 content/credits/*.json 生成根目录 CREDITS.md，并核对每张真实照片都有作者、来源与许可
// 用法：node tools/credits.mjs [--check]   （--check 只检查不写文件）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT = path.join(ROOT, 'content');
const IMG = path.join(ROOT, 'src', 'assets', 'img');
const CREDIT_DIR = path.join(CONTENT, 'credits');

function walk(dir, out) {
  out = out || [];
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

// 作者字段清洗：来源页面常把同一段文字重复两遍，或只写「Unknown author」
export function cleanAuthor(s) {
  s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const h = s.length / 2;
  if (s.length >= 8 && s.length % 2 === 0 && s.slice(0, h) === s.slice(h)) s = s.slice(0, h).trim();
  if (/^unknown( author)?$/i.test(s)) s = '佚名';
  return s;
}

function mdCell(s) {
  return String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

const OK_LICENSE = /^(CC0|CC0 1\.0|PDM|Public Domain|公有领域|CC BY( ?[0-9.]+)?|CC-BY( ?[0-9.]+)?)$/i;
const BAD_LICENSE = /\b(SA|NC|ND)\b|ShareAlike|NonCommercial|NoDerivatives/i;

export function generateCredits() {
  const site = JSON.parse(fs.readFileSync(path.join(CONTENT, 'site.json'), 'utf8'));
  const lessonInfo = {};
  for (const st of site.stages) for (const ls of st.lessons) lessonInfo[ls.id] = { stage: st.title, lesson: ls.title };

  const entries = [];
  const problems = [];
  for (const f of fs.readdirSync(CREDIT_DIR).filter(function (n) { return n.endsWith('.json'); }).sort()) {
    let arr;
    try { arr = JSON.parse(fs.readFileSync(path.join(CREDIT_DIR, f), 'utf8')); } catch (e) { problems.push('许可文件解析失败: ' + f); continue; }
    if (!Array.isArray(arr)) { problems.push('许可文件不是数组: ' + f); continue; }
    for (const c of arr) entries.push(Object.assign({ _file: f }, c));
  }

  // 所有内容与模板文本，用来判断某张图是否真的被引用
  const refText = walk(CONTENT).concat(walk(path.join(ROOT, 'src', 'templates'))).filter(function (p) { return /\.(md|json|html)$/.test(p); }).map(function (p) { return fs.readFileSync(p, 'utf8'); }).join('\n');

  const byFile = {};
  for (const c of entries) {
    const key = c.lesson || c.use;
    const tag = (c._file || '') + ' → ' + (key || '?');
    if (!c.author) problems.push('缺作者: ' + tag);
    if (!c.source) problems.push('缺来源链接: ' + tag);
    if (!c.license) problems.push('缺许可名称: ' + tag);
    else if (!OK_LICENSE.test(String(c.license).trim()) || BAD_LICENSE.test(String(c.license))) problems.push('许可不在允许范围（只接受 CC0、公有领域、CC BY）: ' + tag + ' → ' + c.license);
    if (!c.file) { problems.push('缺文件路径: ' + tag); continue; }
    if (!fs.existsSync(path.join(IMG, c.file))) problems.push('登记的图片文件不存在: ' + tag + ' → ' + c.file);
    if (!refText.includes(c.file)) problems.push('登记了但没有被任何页面引用: ' + tag + ' → ' + c.file);
    byFile[c.file] = c;
  }

  const photos = walk(IMG).filter(function (p) { return /\.(jpe?g|png|webp|avif)$/i.test(p); }).map(function (p) { return path.relative(IMG, p).split(path.sep).join('/'); });
  for (const p of photos) if (!byFile[p]) problems.push('真实照片没有来源与许可登记: ' + p);

  const lessonRows = [];
  const useRows = [];
  const sorted = entries.slice().sort(function (a, b) {
    const ka = a.lesson ? (lessonInfo[a.lesson] ? lessonInfo[a.lesson].stage + a.lesson : a.lesson) : 'zzz' + a.use;
    const kb = b.lesson ? (lessonInfo[b.lesson] ? lessonInfo[b.lesson].stage + b.lesson : b.lesson) : 'zzz' + b.use;
    return ka.localeCompare(kb, 'zh-Hans-CN');
  });
  for (const c of sorted) {
    const where = c.lesson ? (lessonInfo[c.lesson] ? lessonInfo[c.lesson].stage + ' / ' + lessonInfo[c.lesson].lesson : c.lesson) : (USE_LABEL[c.use] || c.use || '');
    const row = '| ' + [mdCell(where), '`src/assets/img/' + mdCell(c.file) + '`', mdCell(c.title || '（无标题）'), mdCell(cleanAuthor(c.author) || '佚名'), c.source ? '[' + mdCell(c.provider || '来源页面') + '](' + c.source + ')' : '', c.licenseUrl ? '[' + mdCell(c.license) + '](' + c.licenseUrl + ')' : mdCell(c.license), mdCell(c.retrieved || '')].join(' | ') + ' |';
    if (c.lesson) lessonRows.push(row); else useRows.push(row);
  }

  const head = '| 用在哪里 | 文件 | 作品 | 作者 | 来源 | 许可 | 取得日期 |\n|---|---|---|---|---|---|---|';
  const lines = [];
  lines.push('# 图片来源与许可');
  lines.push('');
  lines.push('本网站的真实照片全部来自可自由使用的图库，共 ' + entries.length + ' 张，逐张记录如下。站内示意图（SVG 与 Canvas）均为本站自绘，不涉及第三方素材。');
  lines.push('');
  lines.push('许可说明：');
  lines.push('');
  lines.push('- CC0 1.0：作者放弃全部权利，可自由使用，无需署名（https://creativecommons.org/publicdomain/zero/1.0/）。');
  lines.push('- 公有领域（PDM）：作品已不受版权保护。');
  lines.push('- CC BY：可自由使用，但必须署名作者并注明许可（https://creativecommons.org/licenses/by/4.0/）。');
  lines.push('');
  lines.push('本表由 `tools/credits.mjs` 根据 `content/credits/*.json` 自动生成，站内「图片来源与许可」页面（`docs/credits.html`）内容与之同步。');
  lines.push('');
  lines.push('## 课时主图');
  lines.push('');
  lines.push(head);
  lines.push(lessonRows.join('\n') || '| （暂无） | | | | | | |');
  lines.push('');
  lines.push('## 首页与练习配图');
  lines.push('');
  lines.push(head);
  lines.push(useRows.join('\n') || '| （暂无） | | | | | | |');
  lines.push('');
  return { md: lines.join('\n') + '\n', problems: problems, count: entries.length };
}

const USE_LABEL = {
  hero: '首页主图',
  'framing-1': '取景构图练习 第 1 题',
  'framing-2': '取景构图练习 第 2 题',
  'framing-3': '取景构图练习 第 3 题',
  'framing-4': '取景构图练习 第 4 题',
  'framing-5': '取景构图练习 第 5 题'
};

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const check = process.argv.indexOf('--check') >= 0;
  const r = generateCredits();
  if (!check) fs.writeFileSync(path.join(ROOT, 'CREDITS.md'), r.md);
  console.log((check ? '已检查 ' : '已写入 CREDITS.md，共 ') + r.count + ' 张照片');
  if (r.problems.length) {
    console.log('发现 ' + r.problems.length + ' 个问题：');
    r.problems.forEach(function (p) { console.log('- ' + p); });
    process.exit(1);
  }
  console.log('每张照片都有作者、来源与许可，且都在页面上被引用。');
}
