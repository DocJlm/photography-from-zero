// tools/build.mjs — 把 content/ 下的课程内容渲染成 docs/ 下的纯静态站点（零依赖）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontMatter, md, esc, stripMd } from './lib/md.mjs';
import { generateCredits, cleanAuthor } from './credits.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const TPL = path.join(SRC, 'templates');
const CONTENT = path.join(ROOT, 'content');
const OUT = path.join(ROOT, 'docs');
const BASE_URL = (process.env.SITE_BASE_URL || '').replace(/\/$/, '');

const site = JSON.parse(fs.readFileSync(path.join(CONTENT, 'site.json'), 'utf8'));
const warnings = [];
const pages = [];
function warn(m) { warnings.push(m); }

const tplCache = {};
function tpl(name) {
  if (!tplCache[name]) tplCache[name] = fs.readFileSync(path.join(TPL, name), 'utf8');
  return tplCache[name];
}
function render(t, vars) {
  return t.replace(/\{\{(\w+)\}\}/g, function (m, k) { return Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m; });
}
function writeOut(rel, html) {
  const f = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, html);
  pages.push(rel);
}
function prefixOf(rel) {
  const d = rel.split('/').length - 1;
  return d === 0 ? '' : '../'.repeat(d);
}

const stages = site.stages;
const lessonIndex = {};
const allLessons = [];
stages.forEach(function (st, si) {
  st.lessons.forEach(function (ls, li) {
    const e = { stage: st, lesson: ls, si: si, li: li, number: li + 1 };
    lessonIndex[ls.id] = e;
    allLessons.push(e);
  });
});

const credits = {};
const creditDir = path.join(CONTENT, 'credits');
if (fs.existsSync(creditDir)) {
  for (const f of fs.readdirSync(creditDir)) {
    if (!f.endsWith('.json')) continue;
    let arr;
    try { arr = JSON.parse(fs.readFileSync(path.join(creditDir, f), 'utf8')); } catch (e) { warn('credits 解析失败: ' + f); continue; }
    if (!Array.isArray(arr)) { warn('credits 不是数组: ' + f); continue; }
    for (const c of arr) { const key = c.lesson || c.use; if (key) credits[key] = c; }
  }
}

function resolveRef(type, id, prefix) {
  if (type === 'lesson') {
    const e = lessonIndex[id];
    if (e) return prefix + 'lessons/' + e.stage.id + '/' + id + '.html';
    warn('未知课时引用: ' + id); return '#';
  }
  if (type === 'stage') {
    if (stages.some(function (s) { return s.id === id; })) return prefix + 'stages/' + id + '.html';
    warn('未知阶段引用: ' + id); return '#';
  }
  if (type === 'gear') {
    if (site.gear.some(function (g) { return g.id === id; })) return prefix + 'gear/' + id + '.html';
    warn('未知器材页引用: ' + id); return '#';
  }
  if (type === 'tool') {
    if (site.tools.some(function (t) { return t.id === id; })) return prefix + 'tools/' + id + '.html';
    warn('未知工具引用: ' + id); return '#';
  }
  if (type === 'page') {
    const map = { home: 'index.html', courses: 'courses.html', progress: 'progress.html', credits: 'credits.html', about: 'about.html', tools: 'tools/index.html', gear: 'gear/index.html' };
    if (map[id]) return prefix + map[id];
    warn('未知页面引用: ' + id); return '#';
  }
  warn('未知引用类型: ' + type + ':' + id);
  return '#';
}
function makeCtx(rel) {
  const prefix = prefixOf(rel);
  return { prefix: prefix, resolve: function (type, id) { return resolveRef(type, id, prefix); } };
}

function imgSize(file) {
  try {
    const buf = fs.readFileSync(file);
    if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (buf[0] === 0xFF && buf[1] === 0xD8) {
      let o = 2;
      while (o < buf.length - 9) {
        if (buf[o] !== 0xFF) { o++; continue; }
        const marker = buf[o + 1];
        if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC) {
          return { h: buf.readUInt16BE(o + 5), w: buf.readUInt16BE(o + 7) };
        }
        o += 2 + buf.readUInt16BE(o + 2);
      }
    }
    const head = buf.toString('utf8', 0, Math.min(buf.length, 2000));
    if (/<svg/i.test(head)) {
      const vb = /viewBox="([^"]+)"/i.exec(head);
      if (vb) { const p = vb[1].trim().split(/[\s,]+/).map(Number); if (p.length === 4 && p[2] > 0 && p[3] > 0) return { w: p[2], h: p[3] }; }
      const w = /\bwidth="([\d.]+)/i.exec(head); const h = /\bheight="([\d.]+)/i.exec(head);
      if (w && h) return { w: +w[1], h: +h[1] };
    }
  } catch (e) { /* ignore */ }
  return null;
}

function sectionOf(body, name) {
  const re = new RegExp('^##\\s+' + name + '\\s*$', 'm');
  const m = re.exec(body);
  if (!m) return null;
  const rest = body.slice(m.index + m[0].length);
  const next = /^##\s+/m.exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}

function loadLesson(e) {
  const st = e.stage; const ls = e.lesson;
  const file = path.join(CONTENT, 'lessons', st.id, ls.id + '.md');
  const out = { exists: false, meta: {}, bodyHtml: '', keypointsHtml: '', exerciseHtml: '', exerciseText: '', quiz: null, raw: '' };
  if (!fs.existsSync(file)) { warn('缺课时文件: ' + st.id + '/' + ls.id); return out; }
  out.exists = true;
  const parsed = parseFrontMatter(fs.readFileSync(file, 'utf8'));
  out.meta = parsed.meta;
  const body = parsed.body;
  out.raw = body;
  const kp = sectionOf(body, '要点小结');
  const ex = sectionOf(body, '练习');
  const qz = sectionOf(body, '测验');
  const kpIdx = body.search(/^##\s+要点小结\s*$/m);
  let main = kpIdx >= 0 ? body.slice(0, kpIdx) : body;
  main = main.replace(/^##\s+正文\s*$\r?\n?/m, '');
  const ctx = makeCtx('lessons/' + st.id + '/' + ls.id + '.html');
  out.bodyHtml = md(main, ctx);
  out.keypointsHtml = kp ? md(kp, ctx) : '';
  out.exerciseHtml = ex ? md(ex, ctx) : '';
  out.exerciseText = ex ? stripMd(ex) : '';
  if (qz) {
    const qm = /```quiz\s*\n([\s\S]*?)```/.exec(qz);
    if (qm) { try { out.quiz = JSON.parse(qm[1]); } catch (err) { warn('测验 JSON 解析失败: ' + st.id + '/' + ls.id + ' ' + err.message); } }
  }
  const tag = st.id + '/' + ls.id;
  if (!kp) warn('缺要点小结: ' + tag);
  if (!ex) warn('缺练习: ' + tag);
  if (!Array.isArray(out.quiz)) warn('缺测验: ' + tag);
  else {
    if (out.quiz.length < 3 || out.quiz.length > 5) warn('测验题数应在 3-5: ' + tag + ' 实际 ' + out.quiz.length);
    out.quiz.forEach(function (q, i) {
      if (!q.q || !Array.isArray(q.options) || q.options.length < 2 || typeof q.answer !== 'number' || q.answer < 0 || q.answer >= q.options.length || !q.explain) {
        warn('测验题格式有误: ' + tag + ' 第 ' + (i + 1) + ' 题');
      }
    });
    const posCount = {};
    out.quiz.forEach(function (q) { if (typeof q.answer === 'number') posCount[q.answer] = (posCount[q.answer] || 0) + 1; });
    const posKeys = Object.keys(posCount);
    const most = posKeys.length ? Math.max.apply(null, posKeys.map(function (k) { return posCount[k]; })) : 0;
    if (out.quiz.length >= 3 && (posKeys.length < 3 || most > Math.ceil(out.quiz.length / 2))) {
      warn('测验答案位置过于集中: ' + tag + '（正确答案只出现在 ' + posKeys.length + ' 个位置，请打乱选项顺序，让正确答案分散到至少 3 个不同位置）');
    }
  }
  const words = stripMd(main).length;
  if (words < 500) warn('正文偏短(' + words + ' 字): ' + tag);
  return out;
}

function creditCaption(c) {
  if (!c) return '';
  let s = '照片：';
  if (c.source) s += '<a href="' + esc(c.source) + '" target="_blank" rel="noopener">' + esc(c.title || '来源页面') + '</a>';
  else s += esc(c.title || '');
  s += ' · ' + esc(cleanAuthor(c.author) || '佚名') + ' · ' + esc(c.license || '');
  return s;
}

function figureFor(key, file, prefix, alt, opts) {
  opts = opts || {};
  const rel = 'assets/img/' + file;
  const abs = path.join(SRC, rel);
  let useRel = rel;
  let size = fs.existsSync(abs) ? imgSize(abs) : null;
  let missing = false;
  if (!size) {
    missing = true;
    useRel = 'assets/img/placeholder.svg';
    size = imgSize(path.join(SRC, useRel)) || { w: 1200, h: 750 };
  }
  const c = credits[key];
  let cap = c ? creditCaption(c) : '';
  if (!cap && /\.svg$/.test(useRel) && !missing) cap = '示意图：光影课堂自绘';
  const eager = opts.eager ? ' fetchpriority="high"' : '';
  return { html: '<figure class="' + (opts.cls || 'lesson-figure') + '"><img src="' + prefix + useRel + '" alt="' + esc(alt) + '" width="' + size.w + '" height="' + size.h + '"' + (opts.eager ? '' : ' loading="lazy"') + ' decoding="async"' + eager + '>' + (cap ? '<figcaption>' + cap + '</figcaption>' : '') + '</figure>', missing: missing };
}

function navHtml(prefix, active) {
  const items = [
    ['home', '首页', 'index.html'],
    ['courses', '课程体系', 'courses.html'],
    ['tools', '互动工具', 'tools/index.html'],
    ['gear', '器材选型', 'gear/index.html'],
    ['progress', '我的进度', 'progress.html']
  ];
  return items.map(function (it) {
    const cur = it[0] === active ? ' aria-current="page"' : '';
    return '<li><a href="' + prefix + it[2] + '"' + cur + '>' + it[1] + '</a></li>';
  }).join('');
}

function layout(o) {
  const prefix = o.prefix || '';
  const header = render(tpl('header.html'), { p: prefix, nav: navHtml(prefix, o.active || ''), siteTitle: site.title });
  const footer = render(tpl('footer.html'), { p: prefix, year: new Date().getFullYear(), siteTitle: site.title });
  return render(tpl('layout.html'), {
    title: esc(o.title) + ' | ' + site.title,
    desc: esc(o.desc || site.description),
    prefix: prefix,
    bodyClass: o.bodyClass || '',
    dataAttrs: o.dataAttrs || '',
    headExtra: o.headExtra || '',
    header: header,
    footer: footer,
    main: o.main,
    scripts: o.scripts || ''
  });
}

function progressBar(stageId) {
  return '<div class="progress" data-stage-progress="' + stageId + '"><div class="progress-bar" role="progressbar" aria-label="阶段进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span style="width:0%"></span></div><p class="progress-text">尚未开始</p></div>';
}

function stageCard(st, si, prefix) {
  return '<article class="card stage-card">' +
    '<p class="eyebrow">阶段 ' + (si + 1) + ' · ' + st.lessons.length + ' 课时</p>' +
    '<h3><a href="' + prefix + 'stages/' + st.id + '.html">' + esc(st.title) + '</a></h3>' +
    '<p>' + esc(st.summary) + '</p>' +
    progressBar(st.id) +
    '</article>';
}

function lessonItem(e, prefix) {
  const url = prefix + 'lessons/' + e.stage.id + '/' + e.lesson.id + '.html';
  return '<li class="lesson-item" data-lesson="' + e.lesson.id + '">' +
    '<a class="lesson-link" href="' + url + '">' +
    '<span class="lesson-num">' + e.number + '</span>' +
    '<span class="lesson-info"><strong>' + esc(e.lesson.title) + '</strong><span class="lesson-sum">' + esc(e.lesson.summary) + '</span></span>' +
    '<span class="badge" data-lesson-state>未学完</span></a></li>';
}

function toolCard(t, prefix) {
  return '<article class="card tool-card"><h3><a href="' + prefix + 'tools/' + t.id + '.html">' + esc(t.title) + '</a></h3><p>' + esc(t.summary) + '</p><p><a class="btn btn-small" href="' + prefix + 'tools/' + t.id + '.html">打开工具</a></p></article>';
}

function gearCard(g, prefix) {
  return '<article class="card"><h3><a href="' + prefix + 'gear/' + g.id + '.html">' + esc(g.title) + '</a></h3><p>' + esc(g.summary) + '</p></article>';
}

// ---------- 页面 ----------
function buildHome() {
  const hero = figureFor('hero', 'hero.jpg', '', '清晨山坡上的摄影者，远处是层层山峦和薄雾', { cls: 'hero-figure', eager: true });
  if (hero.missing) warn('缺首页主图 hero.jpg');
  const main = render(tpl('home.html'), {
    p: '',
    lessonCount: allLessons.length,
    stageCount: stages.length,
    hero: hero.html,
    stageCards: stages.map(function (st, si) { return stageCard(st, si, ''); }).join(''),
    toolCards: site.tools.map(function (t) { return toolCard(t, ''); }).join(''),
    gearCards: site.gear.map(function (g) { return gearCard(g, ''); }).join('')
  });
  writeOut('index.html', layout({ title: site.tagline, desc: site.description, prefix: '', active: 'home', bodyClass: 'page-home', main: main, scripts: '<script src="assets/js/site-data.js"></script>' }));
}

function buildCourses() {
  const sections = stages.map(function (st, si) {
    const items = st.lessons.map(function (ls) { return lessonItem(lessonIndex[ls.id], ''); }).join('');
    return '<section class="stage-block" id="stage-' + st.id + '">' +
      '<header class="stage-block-head"><p class="eyebrow">阶段 ' + (si + 1) + '</p><h2><a href="stages/' + st.id + '.html">' + esc(st.title) + '</a></h2><p class="section-lead">' + esc(st.description) + '</p>' + progressBar(st.id) + '</header>' +
      '<ol class="lesson-list">' + items + '</ol></section>';
  }).join('');
  const toc = stages.map(function (st, si) { return '<li><a href="#stage-' + st.id + '">' + (si + 1) + '. ' + esc(st.title) + '</a></li>'; }).join('');
  const main = render(tpl('courses.html'), { p: '', stageSections: sections, stageToc: toc, stageCount: stages.length, lessonCount: allLessons.length });
  writeOut('courses.html', layout({ title: '课程体系', desc: '全部 ' + stages.length + ' 个阶段、' + allLessons.length + ' 课时的完整目录。', prefix: '', active: 'courses', main: main, scripts: '<script src="assets/js/site-data.js"></script>' }));
}

function buildStage(st, si) {
  const prefix = '../';
  const items = st.lessons.map(function (ls) { return lessonItem(lessonIndex[ls.id], prefix); }).join('');
  const prev = si > 0 ? '<a class="pager-prev" href="' + prefix + 'stages/' + stages[si - 1].id + '.html"><span>上一阶段</span><strong>' + esc(stages[si - 1].title) + '</strong></a>' : '<span></span>';
  const next = si < stages.length - 1 ? '<a class="pager-next" href="' + prefix + 'stages/' + stages[si + 1].id + '.html"><span>下一阶段</span><strong>' + esc(stages[si + 1].title) + '</strong></a>' : '<span></span>';
  const main = render(tpl('stage.html'), {
    p: prefix, stageId: st.id, stageTitle: esc(st.title), stageDesc: esc(st.description), stageSummary: esc(st.summary),
    stageNumber: si + 1, stageCount: stages.length, lessonItems: items, prev: prev, next: next, progress: progressBar(st.id)
  });
  writeOut('stages/' + st.id + '.html', layout({ title: st.title, desc: st.summary, prefix: prefix, active: 'courses', main: main, scripts: '<script src="' + prefix + 'assets/js/site-data.js"></script>' }));
}

function buildLesson(e) {
  const st = e.stage; const ls = e.lesson;
  const rel = 'lessons/' + st.id + '/' + ls.id + '.html';
  const prefix = prefixOf(rel);
  const d = loadLesson(e);
  const title = d.meta.title || ls.title;
  const summary = d.meta.summary || ls.summary;
  let fig = figureFor(ls.id, 'lessons/' + (d.meta.image || (ls.id + '.jpg')), prefix, d.meta.imageAlt || title, {});
  if (fig.missing && !d.meta.image) {
    const f2 = figureFor(ls.id, 'lessons/' + ls.id + '.svg', prefix, d.meta.imageAlt || title, {});
    if (!f2.missing) fig = f2;
  }
  if (fig.missing) warn('缺课时主图: ' + st.id + '/' + ls.id);
  const gi = allLessons.indexOf(e);
  const pe = gi > 0 ? allLessons[gi - 1] : null;
  const ne = gi < allLessons.length - 1 ? allLessons[gi + 1] : null;
  const prev = pe ? '<a class="pager-prev" href="' + prefix + 'lessons/' + pe.stage.id + '/' + pe.lesson.id + '.html"><span>上一课</span><strong>' + esc(pe.lesson.title) + '</strong></a>' : '<span></span>';
  const next = ne ? '<a class="pager-next" href="' + prefix + 'lessons/' + ne.stage.id + '/' + ne.lesson.id + '.html"><span>下一课</span><strong>' + esc(ne.lesson.title) + '</strong></a>' : '<span></span>';
  const stageLessons = st.lessons.map(function (l) {
    const cur = l.id === ls.id ? ' aria-current="page"' : '';
    return '<li' + (l.id === ls.id ? ' class="is-current"' : '') + '><a href="' + prefix + 'lessons/' + st.id + '/' + l.id + '.html"' + cur + '>' + esc(l.title) + '</a></li>';
  }).join('');
  const quizJson = d.quiz ? JSON.stringify(d.quiz).replace(/</g, '\\u003c') : '[]';
  const body = d.exists ? d.bodyHtml : '<p class="placeholder-note">这一课的内容正在编写中。</p>';
  const main = render(tpl('lesson.html'), {
    p: prefix, stageId: st.id, stageTitle: esc(st.title), stageNumber: e.si + 1, lessonId: ls.id, lessonNumber: e.number,
    title: esc(title), summary: esc(summary), minutes: esc(d.meta.minutes || '8'),
    figure: fig.html, body: body,
    keypoints: d.keypointsHtml || '<p class="placeholder-note">待补充</p>',
    exercise: d.exerciseHtml || '<p class="placeholder-note">待补充</p>',
    quizJson: quizJson, prev: prev, next: next, stageLessons: stageLessons,
    stageUrl: prefix + 'stages/' + st.id + '.html'
  });
  writeOut(rel, layout({ title: title, desc: summary, prefix: prefix, active: 'courses', bodyClass: 'page-lesson', main: main, scripts: '<script src="' + prefix + 'assets/js/quiz.js"></script>' }));
}

function loadGear(g) {
  const file = path.join(CONTENT, 'gear', g.id + '.md');
  if (!fs.existsSync(file)) { warn('缺器材页: ' + g.id); return { exists: false, meta: {}, bodyHtml: '', raw: '' }; }
  const p = parseFrontMatter(fs.readFileSync(file, 'utf8'));
  return { exists: true, meta: p.meta, bodyHtml: md(p.body, makeCtx('gear/' + g.id + '.html')), raw: p.body };
}

function buildGear() {
  const prefix = '../';
  const nav = '<nav class="subnav" aria-label="器材章节"><ul>' + site.gear.map(function (g) {
    return '<li><a href="' + prefix + 'gear/' + g.id + '.html">' + esc(g.title) + '</a></li>';
  }).join('') + '</ul></nav>';
  const overview = loadGear(site.gear[0]);
  const mainIdx = render(tpl('gear-index.html'), {
    p: prefix, subnav: nav, body: overview.bodyHtml || '<p class="placeholder-note">内容正在编写中。</p>',
    gearCards: site.gear.slice(1).map(function (g) { return gearCard(g, prefix); }).join('')
  });
  writeOut('gear/index.html', layout({ title: '器材选型', desc: site.gear[0].summary, prefix: prefix, active: 'gear', main: mainIdx }));
  site.gear.forEach(function (g, i) {
    const d = i === 0 ? overview : loadGear(g);
    const main = render(tpl('gear-page.html'), {
      p: prefix, subnav: nav, title: esc(g.title), summary: esc(g.summary),
      body: d.bodyHtml || '<p class="placeholder-note">内容正在编写中。</p>',
      metaNote: (d.meta.updated ? '<p class="meta-note">信息核对日期：' + esc(d.meta.updated) + (d.meta.source ? '；核对来源：' + esc(d.meta.source) : '') + '</p>' : '')
    });
    writeOut('gear/' + g.id + '.html', layout({ title: g.title, desc: g.summary, prefix: prefix, active: 'gear', main: main }));
  });
}

function buildTools() {
  const prefix = '../';
  const mainIdx = render(tpl('tools/index.html'), { p: prefix, toolCards: site.tools.map(function (t) { return toolCard(t, prefix); }).join('') });
  writeOut('tools/index.html', layout({ title: '互动工具', desc: '曝光三角模拟器、焦段与透视模拟器、取景构图练习。', prefix: prefix, active: 'tools', main: mainIdx }));
  site.tools.forEach(function (t) {
    const vars = { p: prefix };
    let scripts = '<script src="' + prefix + 'assets/js/sim-' + t.id + '.js"></script>';
    if (t.id === 'framing') {
      const f = path.join(CONTENT, 'exercises', 'framing.json');
      let data = [];
      if (fs.existsSync(f)) { try { data = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { warn('framing.json 解析失败'); } }
      else warn('缺 framing.json');
      data.forEach(function (ex) {
        const r = figureFor(ex.id, 'exercises/' + ex.image, prefix, ex.alt || ex.title, {});
        if (r.missing) warn('缺取景练习图: ' + ex.image);
      });
      vars.framingJson = JSON.stringify(data).replace(/</g, '\\u003c');
    }
    const main = render(tpl('tools/' + t.id + '.html'), vars);
    writeOut('tools/' + t.id + '.html', layout({ title: t.title, desc: t.summary, prefix: prefix, active: 'tools', bodyClass: 'page-tool', main: main, scripts: scripts }));
  });
}

function buildProgress() {
  const main = render(tpl('progress.html'), { p: '' });
  writeOut('progress.html', layout({ title: '我的进度', desc: '查看学习进度、作业清单与测验成绩，并可导出或导入进度。', prefix: '', active: 'progress', main: main, scripts: '<script src="assets/js/site-data.js"></script>' }));
}

function buildCredits() {
  const rows = Object.keys(credits).sort().map(function (k) {
    const c = credits[k];
    const where = c.lesson ? ('课时 ' + (lessonIndex[c.lesson] ? lessonIndex[c.lesson].stage.title + ' / ' + lessonIndex[c.lesson].lesson.title : c.lesson)) : ('练习 ' + (c.use || ''));
    return '<tr><td>' + esc(where) + '</td><td>' + (c.source ? '<a href="' + esc(c.source) + '" target="_blank" rel="noopener">' + esc(c.title || '来源页面') + '</a>' : esc(c.title || '')) + '</td><td>' + esc(cleanAuthor(c.author) || '佚名') + '</td><td>' + (c.licenseUrl ? '<a href="' + esc(c.licenseUrl) + '" target="_blank" rel="noopener">' + esc(c.license || '') + '</a>' : esc(c.license || '')) + '</td></tr>';
  }).join('');
  const main = render(tpl('credits.html'), { p: '', rows: rows, count: Object.keys(credits).length });
  writeOut('credits.html', layout({ title: '图片来源与许可', desc: '站内所有真实照片的作者、来源与许可。', prefix: '', active: '', main: main }));
}

function buildAbout() {
  const main = render(tpl('about.html'), { p: '', stageCount: stages.length, lessonCount: allLessons.length });
  writeOut('about.html', layout({ title: '学习指南', desc: '如何使用这个网站学习摄影。', prefix: '', active: '', main: main }));
}

function build404() {
  const main = render(tpl('404.html'), { p: '' });
  writeOut('404.html', layout({ title: '页面不存在', desc: '找不到这个页面。', prefix: '', active: '', main: main }));
}

function buildData() {
  const lessons = allLessons.map(function (e) {
    const d = loadLesson(e);
    return {
      id: e.lesson.id, stage: e.stage.id, stageTitle: e.stage.title, number: e.number,
      title: d.meta.title || e.lesson.title, summary: d.meta.summary || e.lesson.summary,
      url: 'lessons/' + e.stage.id + '/' + e.lesson.id + '.html',
      exercise: (d.exerciseText || '').slice(0, 90),
      hasQuiz: Array.isArray(d.quiz) && d.quiz.length > 0
    };
  });
  const stageData = stages.map(function (st) { return { id: st.id, title: st.title, url: 'stages/' + st.id + '.html', lessons: st.lessons.map(function (l) { return l.id; }) }; });
  fs.mkdirSync(path.join(OUT, 'assets/js'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'assets/js/site-data.js'), '(function(w){w.PL_SITE=' + JSON.stringify({ lessons: lessons, stages: stageData }) + ';})(window);\n');
  const idx = [];
  allLessons.forEach(function (e) {
    const d = loadLesson(e);
    const text = stripMd(d.raw);
    idx.push({ t: d.meta.title || e.lesson.title, u: 'lessons/' + e.stage.id + '/' + e.lesson.id + '.html', k: '课时', s: e.stage.title, x: ((d.meta.summary || e.lesson.summary) + ' ' + text).slice(0, 500) });
  });
  site.gear.forEach(function (g) {
    const d = loadGear(g);
    idx.push({ t: g.title, u: 'gear/' + g.id + '.html', k: '器材', s: '器材选型', x: (g.summary + ' ' + stripMd(d.raw)).slice(0, 500) });
  });
  site.tools.forEach(function (t) {
    idx.push({ t: t.title, u: 'tools/' + t.id + '.html', k: '工具', s: '互动工具', x: t.summary });
  });
  fs.writeFileSync(path.join(OUT, 'assets/js/search-index.js'), 'window.PL_SEARCH=' + JSON.stringify(idx) + ';\n');
  return lessons;
}

function buildSitemap() {
  if (!BASE_URL) return;
  const urls = pages.map(function (p) { return '<url><loc>' + BASE_URL + '/' + p + '</loc></url>'; }).join('');
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + urls + '</urlset>\n');
}

function copyAssets() {
  const from = path.join(SRC, 'assets');
  const to = path.join(OUT, 'assets');
  fs.mkdirSync(to, { recursive: true });
  fs.cpSync(from, to, { recursive: true });
}

// ---------- 校验（供 tools/check-stage.mjs 调用，不写任何文件） ----------
export function checkStage(stageId) {
  const st = stages.find(function (s) { return s.id === stageId; });
  if (!st) return ['未知阶段: ' + stageId];
  const before = warnings.length;
  st.lessons.forEach(function (ls) { loadLesson(lessonIndex[ls.id]); });
  const mine = warnings.slice(before);
  st.lessons.forEach(function (ls) {
    const jpg = path.join(SRC, 'assets/img/lessons', ls.id + '.jpg');
    const svg = path.join(SRC, 'assets/img/lessons', ls.id + '.svg');
    if (!fs.existsSync(jpg) && !fs.existsSync(svg)) mine.push('缺课时主图: ' + stageId + '/' + ls.id);
    else if (fs.existsSync(jpg) && !credits[ls.id]) mine.push('主图缺少来源与许可登记: ' + stageId + '/' + ls.id);
  });
  return mine;
}

// ---------- 执行 ----------
function main() {
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
buildHome();
buildCourses();
stages.forEach(buildStage);
allLessons.forEach(buildLesson);
buildGear();
buildTools();
buildProgress();
buildCredits();
const creditReport = generateCredits();
fs.writeFileSync(path.join(ROOT, 'CREDITS.md'), creditReport.md);
creditReport.problems.forEach(function (p) { warn('许可登记: ' + p); });
buildAbout();
build404();
const lessonData = buildData();
copyAssets();
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
buildSitemap();

const report = { pages: pages.length, lessons: lessonData.length, warnings: warnings };
fs.mkdirSync(path.join(ROOT, '.verify'), { recursive: true });
fs.writeFileSync(path.join(ROOT, '.verify', 'build-report.json'), JSON.stringify(report, null, 2) + '\n');
console.log('已生成 ' + pages.length + ' 个页面，课时 ' + lessonData.length + ' 篇，警告 ' + warnings.length + ' 条');
if (warnings.length) console.log(warnings.slice(0, 40).join('\n') + (warnings.length > 40 ? '\n… 其余 ' + (warnings.length - 40) + ' 条见 .verify/build-report.json' : ''));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
