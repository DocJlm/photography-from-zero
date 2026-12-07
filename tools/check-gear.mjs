#!/usr/bin/env node
// tools/check-gear.mjs — 校验器材库页面（只读，不写文件）：node tools/check-gear.mjs [页面id ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontMatter, stripMd } from './lib/md.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT = path.join(ROOT, 'content');
const site = JSON.parse(fs.readFileSync(path.join(CONTENT, 'site.json'), 'utf8'));
const gearIds = site.gear.map(function (g) { return g.id; });
const lessonIds = new Set();
site.stages.forEach(function (st) { st.lessons.forEach(function (l) { lessonIds.add(l.id); }); });
const toolIds = new Set(site.tools.map(function (t) { return t.id; }));
const stageIds = new Set(site.stages.map(function (s) { return s.id; }));
const okMap = { lesson: lessonIds, gear: new Set(gearIds), tool: toolIds, stage: stageIds };

const args = process.argv.slice(2);
const targets = args.length ? args : gearIds;

const COVER = {
  'gear-cameras': ['手机', '卡片', '微单', '单反', '中画幅', '胶片', '运动相机', '无人机'],
  'gear-lenses': ['焦段', '卡口', '定焦', '变焦', '光圈'],
  'gear-accessories': ['三脚架', '滤镜', '闪光灯', '稳定器', '存储卡', '摄影包'],
  'gear-video': ['麦克风', '稳定器']
};

function cols(r) { return r.trim().replace(/^\||\|$/g, '').split('|').length; }

let total = 0;
for (const id of targets) {
  const issues = [];
  const file = path.join(CONTENT, 'gear', id + '.md');
  if (!fs.existsSync(file)) { console.log(id + '：缺文件 content/gear/' + id + '.md'); total++; continue; }
  const text = fs.readFileSync(file, 'utf8');
  const parsed = parseFrontMatter(text);
  const meta = parsed.meta; const body = parsed.body;
  if (!meta.title) issues.push('缺 front matter title');
  if (!meta.summary) issues.push('缺 front matter summary');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.updated || '')) issues.push('缺 front matter updated（格式 2026-12-07）');
  if (!meta.source) issues.push('缺 front matter source（核对所依据的主要来源）');
  const plain = stripMd(body);
  if (plain.length < 1500) issues.push('正文偏短：' + plain.length + ' 字（建议 1500 字以上）');
  if (plain.length > 9000) issues.push('正文偏长：' + plain.length + ' 字（建议拆成更短的段落或表格）');
  const heads = body.split('\n').filter(function (l) { return /^#{1,4}\s/.test(l); });
  if (!heads.length) issues.push('没有小标题');
  if (heads.some(function (l) { return /^#\s/.test(l); })) issues.push('不要用一级标题 #（页面标题已经是 h1）');
  if (/!\[/.test(body) || /img:/.test(body)) issues.push('器材页不配图');

  const refRe = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;
  let m;
  while ((m = refRe.exec(body))) {
    const ref = m[1]; const i = ref.indexOf(':');
    const type = i > 0 ? ref.slice(0, i).trim() : 'lesson';
    const rid = i > 0 ? ref.slice(i + 1).trim() : ref.trim();
    if (!okMap[type]) { issues.push('未知引用类型：' + ref); continue; }
    if (!okMap[type].has(rid)) issues.push('引用了不存在的' + type + '：' + rid);
  }

  const lines = body.split('\n');
  let tableCount = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].indexOf('|') >= 0 && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      tableCount++;
      const n = cols(lines[i]);
      if (n > 5) issues.push('第 ' + (i + 1) + ' 行附近的表格有 ' + n + ' 列（最多 5 列）');
      let j = i + 2;
      while (j < lines.length && lines[j].indexOf('|') >= 0 && lines[j].trim()) {
        if (cols(lines[j]) !== n) issues.push('表格第 ' + (j + 1) + ' 行列数不一致（表头 ' + n + ' 列）');
        j++;
      }
      i = j - 1;
    }
  }

  const hasPrice = /(\d[\d,]*\s*元|[¥￥]\s?\d)/.test(body);
  if (hasPrice && !/来源|官网|官方|核对/.test(body + ' ' + (meta.source || ''))) issues.push('写了价格但没有写明来源');
  if (/最值得买|闭眼入|无脑入|必买|全网第一|吊打/.test(body)) issues.push('出现广告语');
  for (const k of ['适合', '优点', '缺点', '误区']) {
    if (body.indexOf(k) < 0) issues.push('缺少「' + k + '」相关说明');
  }
  const cover = COVER[id] || [];
  for (const k of cover) if (body.indexOf(k) < 0) issues.push('缺少品类或要点：' + k);

  if (id === 'gear-budget') {
    for (const tier of ['0', '3 千', '8 千', '1.5 万', '3 万']) if (body.indexOf(tier) < 0) issues.push('缺少预算档：' + tier);
    if (body.indexOf('需求') < 0) issues.push('缺少「需求 → 器材」决策表');
    if (tableCount < 2) issues.push('预算页至少要有两张决策表（预算档 + 需求对照）');
  }

  if (issues.length) {
    total += issues.length;
    console.log(id + ' 有 ' + issues.length + ' 个问题：');
    issues.forEach(function (x) { console.log('- ' + x); });
  } else {
    console.log(id + ' 通过（正文 ' + plain.length + ' 字，表格 ' + tableCount + ' 张）。');
  }
}
process.exit(total ? 1 : 0);
