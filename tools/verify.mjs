#!/usr/bin/env node
// tools/verify.mjs — 自动化验收：静态链接与本地化、逐页控制台与布局、交互与进度持久化、离线打开、截图与联系表
// 用法：node tools/verify.mjs [--skip-shots] [--only static,pages,interact,offline]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { startServer } from './serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');
const OUT = path.join(ROOT, '.verify');
const PORT = parseInt(process.env.VERIFY_PORT || '4180', 10);
const BASE = 'http://127.0.0.1:' + PORT + '/';
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const argv = process.argv.slice(2);
const onlyArg = (argv.find(function (a) { return a.indexOf('--only=') === 0; }) || '').slice(7);
const ONLY = onlyArg ? onlyArg.split(',') : ['static', 'pages', 'interact', 'offline'];
const SKIP_SHOTS = argv.indexOf('--skip-shots') >= 0;

const issues = [];
function add(page, type, detail, size) { issues.push({ page: page, size: size || '', type: type, detail: detail }); }

function walk(dir, out) {
  out = out || [];
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

function staticCheck() {
  const htmlFiles = walk(DOCS).filter(function (f) { return f.endsWith('.html'); });
  const missing = new Set(); const external = new Set();
  const subRe = /<(script|link|img|source|iframe)[^>]*\s(?:href|src)="(https?:[^"]+)"/gi;
  for (const f of htmlFiles) {
    const rel = path.relative(DOCS, f);
    const html = fs.readFileSync(f, 'utf8');
    let m;
    const re = /(?:href|src)="([^"]+)"/g;
    while ((m = re.exec(html))) {
      const ref = m[1];
      if (ref.startsWith('#') || ref.startsWith('mailto:') || ref.startsWith('data:')) continue;
      if (/^https?:\/\//.test(ref)) continue;
      const target = ref.split('#')[0].split('?')[0];
      if (!target) continue;
      let abs = path.resolve(path.dirname(f), target);
      if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) abs = path.join(abs, 'index.html');
      if (!fs.existsSync(abs)) missing.add(rel + ' → ' + ref);
    }
    while ((m = subRe.exec(html))) external.add(rel + ' → ' + m[2]);
  }
  const css = path.join(DOCS, 'assets/css/style.css');
  if (fs.existsSync(css)) {
    const txt = fs.readFileSync(css, 'utf8');
    const um = /url\((https?:[^)]+)\)/g; let u;
    while ((u = um.exec(txt))) external.add('style.css → ' + u[1]);
    if (/@import\s+url\(https?:/.test(txt)) external.add('style.css → @import 外部样式');
  }
  missing.forEach(function (x) { add(x.split(' → ')[0], '断链', x.split(' → ')[1]); });
  external.forEach(function (x) { add(x.split(' → ')[0], '外部资源', x.split(' → ')[1]); });
  return { pages: htmlFiles.length, missing: missing.size, external: external.size };
}

function pageAudit() {
  var out = { overflowX: false, scrollWidth: 0, innerWidth: 0, textOverflow: [], badImages: [], noAlt: [], unnamed: [], h1: 0, title: document.title, lang: document.documentElement.lang, hasMain: !!document.querySelector('main') };
  var de = document.documentElement;
  out.scrollWidth = de.scrollWidth; out.innerWidth = window.innerWidth;
  out.overflowX = de.scrollWidth > window.innerWidth + 1;
  out.h1 = document.querySelectorAll('h1').length;
  function scrollableAncestor(el) {
    var p = el.parentElement;
    while (p) {
      var cs = getComputedStyle(p);
      if (cs.overflowX === 'auto' || cs.overflowX === 'scroll' || cs.overflowX === 'hidden') return true;
      p = p.parentElement;
    }
    return false;
  }
  function snippet(el) { return (el.textContent || '').trim().slice(0, 24); }
  var all = document.querySelectorAll('body *');
  for (var i = 0; i < all.length; i++) {
    var el = all[i];
    var cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    var tag = el.tagName.toLowerCase();
    if (tag === 'img') {
      var src = el.getAttribute('src') || '(img)';
      if (!el.hasAttribute('alt')) out.noAlt.push(src);
      if (!el.complete || el.naturalWidth === 0) { out.badImages.push(src + ' 未加载'); continue; }
      if (cs.objectFit === 'fill') {
        var r = el.getBoundingClientRect();
        var nr = el.naturalWidth / el.naturalHeight; var rr = r.width / r.height;
        if (r.width > 0 && Math.abs(nr - rr) / nr > 0.02) out.badImages.push(src + ' 变形');
      }
      continue;
    }
    if (tag === 'svg' || tag === 'path' || tag === 'circle' || tag === 'rect' || tag === 'canvas' || tag === 'text' || tag === 'tspan' || tag === 'g' || tag === 'line' || tag === 'polygon' || tag === 'polyline' || tag === 'ellipse' || tag === 'use' || tag === 'defs') continue;
    var rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.right > window.innerWidth + 1 && !scrollableAncestor(el)) {
      out.textOverflow.push(tag + (el.className ? '.' + String(el.className).split(' ')[0] : '') + ' 超出视口 ' + Math.round(rect.right - window.innerWidth) + 'px：' + snippet(el));
    }
    var blockish = cs.display === 'block' || cs.display === 'flex' || cs.display === 'grid' || cs.display === 'list-item' || cs.display === 'table-cell' || cs.display === 'flow-root';
    if (blockish && cs.overflowX === 'visible' && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) {
      var hasText = false;
      for (var c = 0; c < el.childNodes.length; c++) if (el.childNodes[c].nodeType === 3 && el.childNodes[c].textContent.trim()) hasText = true;
      if (hasText) out.textOverflow.push(tag + (el.className ? '.' + String(el.className).split(' ')[0] : '') + ' 文字溢出 ' + (el.scrollWidth - el.clientWidth) + 'px：' + snippet(el));
    }
  }
  var controls = document.querySelectorAll('a, button, input, select, textarea');
  for (var k = 0; k < controls.length; k++) {
    var c = controls[k];
    if (c.type === 'hidden') continue;
    var name = (c.textContent || '').trim() || c.getAttribute('aria-label') || c.getAttribute('title') || (c.labels && c.labels.length ? (c.labels[0].textContent || '').trim() : '') || (c.getAttribute('aria-labelledby') ? 'byid' : '');
    if (!name) {
      var imgAlt = c.querySelector('img[alt]');
      if (imgAlt && imgAlt.getAttribute('alt').trim()) name = 'img';
    }
    if (!name) out.unnamed.push(c.tagName.toLowerCase() + (c.className ? '.' + String(c.className).split(' ')[0] : ''));
  }
  return out;
}

async function checkPage(browser, rel, size, shotsDir) {
  const page = await browser.newPage();
  await page.setViewport(size === 'mobile' ? { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { width: 1440, height: 900, deviceScaleFactor: 1 });
  const errs = [];
  page.on('console', function (m) { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.on('pageerror', function (e) { errs.push('pageerror: ' + e.message); });
  page.on('requestfailed', function (r) { errs.push('requestfailed: ' + r.url()); });
  page.on('response', function (r) { if (r.status() >= 400) errs.push('http ' + r.status() + ': ' + r.url()); });
  try {
    await page.goto(BASE + rel, { waitUntil: 'load', timeout: 30000 });
  } catch (e) {
    add(rel, '加载失败', e.message, size);
    await page.close();
    return;
  }
  // 触发并等待懒加载图片，否则下面的审计会把「还没加载」误判成「加载失败」
  await page.evaluate(async function () {
    var step = Math.max(200, Math.floor(window.innerHeight * 0.8));
    for (var y = 0; y < document.body.scrollHeight; y += step) { window.scrollTo(0, y); await new Promise(function (r) { setTimeout(r, 60); }); }
    window.scrollTo(0, 0);
    var imgs = Array.prototype.slice.call(document.images);
    imgs.forEach(function (im) { if (im.loading === 'lazy') im.loading = 'eager'; });
    await Promise.all(imgs.map(function (im) {
      if (im.complete) return null;
      return new Promise(function (r) { im.addEventListener('load', r); im.addEventListener('error', r); setTimeout(r, 8000); });
    }));
    window.scrollTo(0, 0);
  });
  const a = await page.evaluate(pageAudit);
  if (a.overflowX) add(rel, '横向滚动', 'scrollWidth ' + a.scrollWidth + ' > 视口 ' + a.innerWidth, size);
  a.textOverflow.slice(0, 6).forEach(function (x) { add(rel, '文字溢出', x, size); });
  a.badImages.forEach(function (x) { add(rel, '图片异常', x, size); });
  a.noAlt.forEach(function (x) { add(rel, '图片缺 alt', x, size); });
  a.unnamed.forEach(function (x) { add(rel, '控件无名称', x, size); });
  if (a.h1 !== 1) add(rel, '标题层级', 'h1 数量为 ' + a.h1, size);
  if (!a.title) add(rel, '标题缺失', 'document.title 为空', size);
  if (a.lang !== 'zh-CN') add(rel, '语言属性', 'lang=' + a.lang, size);
  if (!a.hasMain) add(rel, '缺少 main', '页面没有 main 地标', size);
  errs.forEach(function (x) { add(rel, '脚本或请求错误', x, size); });
  if (shotsDir) {
    const file = path.join(shotsDir, size, rel.replace(/[\/]/g, '__').replace(/\.html$/, '') + '.jpg');
    try { await page.screenshot({ path: file, type: 'jpeg', quality: 70 }); } catch (e) { add(rel, '截图失败', e.message, size); }
  }
  await page.close();
}

async function pageChecks(browser, shotsDir) {
  const pages = walk(DOCS).filter(function (f) { return f.endsWith('.html'); }).map(function (f) { return path.relative(DOCS, f).split(path.sep).join('/'); });
  const jobs = [];
  for (const rel of pages) for (const size of ['desktop', 'mobile']) jobs.push({ rel: rel, size: size });
  let done = 0;
  const worker = async function () {
    while (jobs.length) {
      const j = jobs.shift();
      await checkPage(browser, j.rel, j.size, shotsDir);
      done++;
    }
  };
  const pool = [];
  for (let i = 0; i < 6; i++) pool.push(worker());
  await Promise.all(pool);
  return { pages: pages.length, loads: done };
}

function findLessonWithQuiz() {
  const files = walk(path.join(DOCS, 'lessons')).filter(function (f) { return f.endsWith('.html'); });
  for (const f of files) {
    const html = fs.readFileSync(f, 'utf8');
    const m = /<script type="application\/json" id="quiz-data">([\s\S]*?)<\/script>/.exec(html);
    if (m && m[1].trim() !== '[]') return path.relative(DOCS, f).split(path.sep).join('/');
  }
  return null;
}

async function interactionChecks(browser) {
  const result = { lesson: null, steps: [] };
  const step = function (name, ok, detail) { result.steps.push({ name: name, ok: !!ok, detail: detail || '' }); if (!ok) add('交互', name, detail || ''); };
  const lesson = findLessonWithQuiz();
  if (!lesson) { step('找到带测验的课时', false, '当前没有课时带测验'); return result; }
  result.lesson = lesson;
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  const errs = [];
  page.on('pageerror', function (e) { errs.push(e.message); });
  page.on('console', function (m) { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(BASE + lesson, { waitUntil: 'load' });
  await page.evaluate(function () { localStorage.clear(); });
  await page.reload({ waitUntil: 'load' });
  const lessonId = await page.evaluate(function () { return document.querySelector('.lesson').getAttribute('data-lesson'); });

  const quizCount = await page.evaluate(function () { return document.querySelectorAll('.quiz-item').length; });
  step('测验渲染', quizCount >= 3 && quizCount <= 5, '题目数 ' + quizCount);
  await page.evaluate(function () {
    document.querySelectorAll('.quiz-item').forEach(function (fs, i) {
      var inputs = fs.querySelectorAll('input[type=radio]');
      inputs[i % inputs.length].click();
    });
  });
  const quizState = await page.evaluate(function (id) {
    var q = window.PL.getQuiz(id);
    var fb = document.querySelectorAll('.quiz-feedback:not([hidden])').length;
    return { q: q, fb: fb, score: document.querySelector('.quiz-score').textContent };
  }, lessonId);
  step('测验作答与反馈', quizState.fb === quizCount && !!quizState.q && typeof quizState.q.score === 'number', '反馈 ' + quizState.fb + ' 条，成绩 ' + JSON.stringify(quizState.q) + '，' + quizState.score);

  await page.click('[data-homework]');
  await page.click('[data-complete]');
  const before = await page.evaluate(function (id) {
    return { completed: window.PL.isCompleted(id), hw: window.PL.isHomeworkDone(id), pressed: document.querySelector('[data-complete]').getAttribute('aria-pressed'), badge: document.querySelector('[data-lesson-state]').textContent };
  }, lessonId);
  step('标记学完与作业勾选', before.completed && before.hw && before.pressed === 'true' && before.badge === '已学完', JSON.stringify(before));
  await page.reload({ waitUntil: 'load' });
  const after = await page.evaluate(function (id) {
    return { completed: window.PL.isCompleted(id), hw: window.PL.isHomeworkDone(id), pressed: document.querySelector('[data-complete]').getAttribute('aria-pressed'), checked: document.querySelector('[data-homework]').checked, quiz: !!window.PL.getQuiz(id) };
  }, lessonId);
  step('刷新后进度保留', after.completed && after.hw && after.pressed === 'true' && after.checked && after.quiz, JSON.stringify(after));

  await page.goto(BASE + 'progress.html', { waitUntil: 'load' });
  const prog = await page.evaluate(function () {
    var stats = document.querySelector('[data-progress-stats]').textContent;
    var checked = document.querySelectorAll('[data-hw-toggle]:checked').length;
    var rows = document.querySelectorAll('.quiz-row').length;
    return { stats: stats, checked: checked, rows: rows };
  });
  step('进度页汇总', prog.checked === 1 && prog.rows === 1 && /1 \/ \d+/.test(prog.stats), JSON.stringify(prog));

  const exported = await page.evaluate(function () { return window.PL.exportJSON(); });
  let parsed = null; try { parsed = JSON.parse(exported); } catch (e) { parsed = null; }
  step('导出进度', !!parsed && !!parsed.completed[lessonId] && !!parsed.homework[lessonId] && !!parsed.quiz[lessonId], exported.slice(0, 120));
  await page.evaluate(function () { localStorage.clear(); });
  await page.reload({ waitUntil: 'load' });
  const cleared = await page.evaluate(function (id) { return { c: window.PL.isCompleted(id), stats: document.querySelector('[data-progress-stats]').textContent }; }, lessonId);
  step('清空后进度归零', cleared.c === false && /0 \/ \d+/.test(cleared.stats), JSON.stringify(cleared));
  const imp = await page.evaluate(function (text) { var r = window.PL.importJSON(text); return { r: r, c: window.PL.isCompleted('__ID__'), stats: document.querySelector('[data-progress-stats]').textContent, checked: document.querySelectorAll('[data-hw-toggle]:checked').length }; }, exported.replace('__ID__', lessonId));
  const impFixed = await page.evaluate(function (text, id) { var r = window.PL.importJSON(text); return { r: r, c: window.PL.isCompleted(id), stats: document.querySelector('[data-progress-stats]').textContent, checked: document.querySelectorAll('[data-hw-toggle]:checked').length }; }, exported, lessonId);
  void imp;
  step('导入后进度恢复', impFixed.r.ok && impFixed.c === true && impFixed.checked === 1 && /1 \/ \d+/.test(impFixed.stats), JSON.stringify(impFixed));
  const bad = await page.evaluate(function () { return window.PL.importJSON('not json'); });
  step('导入非法文件被拒绝', bad.ok === false, JSON.stringify(bad));

  await page.goto(BASE + 'index.html', { waitUntil: 'load' });
  const search = await page.evaluate(async function () {
    document.querySelector('[data-open-search]').click();
    var input = document.getElementById('search-input');
    input.value = '光圈';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(function (r) { setTimeout(r, 600); });
    var links = Array.prototype.map.call(document.querySelectorAll('#search-results a'), function (a) { return a.getAttribute('href'); });
    return { open: document.getElementById('search-dialog').open, count: links.length, first: links[0] || '' };
  });
  let firstOk = false;
  if (search.first) {
    const firstRel = search.first.indexOf(BASE) === 0 ? search.first.slice(BASE.length) : search.first;
    firstOk = fs.existsSync(path.resolve(DOCS, firstRel.split('#')[0]));
  }
  step('站内搜索', search.open && search.count > 0 && firstOk, JSON.stringify(search));
  await page.close();

  const simPage = await browser.newPage();
  await simPage.setViewport({ width: 1280, height: 900 });
  simPage.on('pageerror', function (e) { errs.push('sim: ' + e.message); });
  simPage.on('console', function (m) { if (m.type() === 'error') errs.push('sim: ' + m.text()); });
  await simPage.goto(BASE + 'tools/exposure.html', { waitUntil: 'load' });
  const exp = await simPage.evaluate(function () {
    function sig() { var c = document.getElementById('expCanvas'); var g = c.getContext('2d'); var d = g.getImageData(0, 0, c.width, c.height).data; var s = 0; for (var i = 0; i < d.length; i += 4001) s = (s * 31 + d[i]) % 1000003; return s; }
    var a = document.getElementById('expAperture'); var s = document.getElementById('expShutter'); var i = document.getElementById('expIso');
    var before = { sig: sig(), delta: document.getElementById('expDelta').textContent, dof: document.getElementById('expDof').textContent };
    a.value = 1; s.value = 2; i.value = 0; a.dispatchEvent(new Event('input', { bubbles: true }));
    var mid = { sig: sig(), delta: document.getElementById('expDelta').textContent, dof: document.getElementById('expDof').textContent, status: document.getElementById('expStatus').textContent };
    document.querySelector('[data-preset="night"]').click();
    var night = { sig: sig(), delta: document.getElementById('expDelta').textContent, noise: document.getElementById('expNoise').textContent };
    return { before: before, mid: mid, night: night };
  });
  step('曝光模拟器响应', exp.before.sig !== exp.mid.sig && exp.mid.dof !== exp.before.dof && exp.mid.delta === '正常' && exp.night.delta === '正常', JSON.stringify(exp));

  await simPage.goto(BASE + 'tools/focal.html', { waitUntil: 'load' });
  const foc = await simPage.evaluate(function () {
    function sig() { var c = document.getElementById('focalCanvas'); var g = c.getContext('2d'); var d = g.getImageData(0, 0, c.width, c.height).data; var s = 0; for (var i = 0; i < d.length; i += 4001) s = (s * 31 + d[i]) % 1000003; return s; }
    var f = document.getElementById('focalLength'); var dist = document.getElementById('focalDist');
    var before = { sig: sig(), angle: document.getElementById('focalAngle').textContent, bg: document.getElementById('focalBg').textContent };
    dist.value = 71; dist.dispatchEvent(new Event('input', { bubbles: true }));
    var far = { sig: sig(), bg: document.getElementById('focalBg').textContent };
    f.value = 6; f.dispatchEvent(new Event('input', { bubbles: true }));
    var tele = { sig: sig(), angle: document.getElementById('focalAngle').textContent };
    return { before: before, far: far, tele: tele };
  });
  step('焦段模拟器响应', foc.before.sig !== foc.far.sig && foc.far.sig !== foc.tele.sig && foc.before.bg !== foc.far.bg && foc.tele.angle !== foc.before.angle, JSON.stringify(foc));

  await simPage.goto(BASE + 'tools/framing.html', { waitUntil: 'load' });
  await new Promise(function (r) { setTimeout(r, 800); });
  const box = await simPage.evaluate(function () { var r = document.getElementById('framingCanvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await simPage.mouse.move(box.x + box.w / 2, box.y + box.h / 2);
  await simPage.mouse.down();
  await simPage.mouse.move(box.x + box.w / 2 + 60, box.y + box.h / 2 + 20, { steps: 5 });
  await simPage.mouse.up();
  await simPage.click('#framingCheck');
  const fr = await simPage.evaluate(function () {
    var items = Array.prototype.map.call(document.querySelectorAll('#framingFeedback li'), function (li) { return li.className + ':' + li.textContent; });
    return { items: items, saved: Object.keys(window.PL.state().framing) };
  });
  step('取景练习可操作', fr.items.length >= 2 && fr.saved.length === 1, JSON.stringify(fr));
  await simPage.close();
  step('交互过程无脚本错误', errs.length === 0, errs.slice(0, 5).join(' | '));
  return result;
}

async function offlineCheck(browser) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  const errs = [];
  page.on('pageerror', function (e) { errs.push(e.message); });
  page.on('console', function (m) { if (m.type() === 'error') errs.push(m.text()); });
  const url = 'file://' + path.join(DOCS, 'index.html');
  await page.goto(url, { waitUntil: 'load' });
  const home = await page.evaluate(function () {
    var imgs = Array.prototype.slice.call(document.images);
    return { broken: imgs.filter(function (i) { return !i.complete || i.naturalWidth === 0; }).length, total: imgs.length, links: document.querySelectorAll('a[href]').length, ls: (function () { try { localStorage.setItem('pl.test', '1'); var v = localStorage.getItem('pl.test'); localStorage.removeItem('pl.test'); return v === '1'; } catch (e) { return false; } })() };
  });
  if (home.broken > 0) add('index.html', '离线图片', home.broken + ' 张图片未加载');
  if (!home.ls) add('index.html', '离线进度', 'file:// 下 localStorage 不可用');
  const href = await page.evaluate(function () { var a = document.querySelector('a[href*="lessons/basics/"]'); return a ? a.getAttribute('href') : ''; });
  await page.goto('file://' + path.resolve(DOCS, href), { waitUntil: 'load' });
  const lesson = await page.evaluate(function () { return { title: document.title, h1: (document.querySelector('h1') || {}).textContent || '', complete: !!document.querySelector('[data-complete]') }; });
  if (!lesson.h1 || !lesson.complete) add('离线课时页', '离线打开', JSON.stringify(lesson));
  errs.forEach(function (e) { add('离线', '脚本错误', e); });
  await page.close();
  return { home: home, lesson: lesson, errors: errs };
}

async function makeSheets(browser, shotsDir, size) {
  if (!fs.existsSync(shotsDir)) return 0;
  const files = fs.readdirSync(shotsDir).filter(function (f) { return f.endsWith('.jpg'); }).sort();
  const sheetDir = path.join(OUT, 'sheets');
  fs.mkdirSync(sheetDir, { recursive: true });
  const per = 12; let n = 0;
  for (let i = 0; i < files.length; i += per) {
    const chunk = files.slice(i, i + per);
    const cells = chunk.map(function (f) { return '<figure><img src="' + path.join(shotsDir, f) + '"><figcaption>' + f.replace(/</g, '&lt;') + '</figcaption></figure>'; }).join('');
    const html = '<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:10px;font:11px sans-serif;background:#fff}.g{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}figure{margin:0}img{width:100%;border:1px solid #ccc;display:block}figcaption{padding:2px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}</style><div class="g">' + cells + '</div>';
    const tmp = path.join(sheetDir, 'tmp-' + size + '-' + n + '.html');
    fs.writeFileSync(tmp, html);
    const page = await browser.newPage();
    await page.setViewport({ width: 1600, height: 900 });
    await page.goto('file://' + tmp, { waitUntil: 'load' });
    await page.screenshot({ path: path.join(sheetDir, size + '-' + String(n + 1).padStart(2, '0') + '.jpg'), type: 'jpeg', quality: 78, fullPage: true });
    await page.close();
    fs.rmSync(tmp, { force: true });
    n++;
  }
  return n;
}

const server = await startServer(PORT, DOCS);
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--allow-file-access-from-files'] });
const report = { startedAt: new Date().toISOString(), static: null, pages: null, interact: null, offline: null, sheets: {} };
try {
  if (ONLY.indexOf('static') >= 0) report.static = staticCheck();
  const shotsRoot = path.join(OUT, 'shots');
  if (ONLY.indexOf('pages') >= 0) {
    const shotsDir = SKIP_SHOTS ? null : shotsRoot;
    if (shotsDir) { fs.rmSync(shotsRoot, { recursive: true, force: true }); fs.mkdirSync(path.join(shotsRoot, 'desktop'), { recursive: true }); fs.mkdirSync(path.join(shotsRoot, 'mobile'), { recursive: true }); }
    report.pages = await pageChecks(browser, shotsDir ? shotsRoot : null);
    if (shotsDir) {
      report.sheets.desktop = await makeSheets(browser, path.join(shotsRoot, 'desktop'), 'desktop');
      report.sheets.mobile = await makeSheets(browser, path.join(shotsRoot, 'mobile'), 'mobile');
    }
  }
  if (ONLY.indexOf('interact') >= 0) report.interact = await interactionChecks(browser);
  if (ONLY.indexOf('offline') >= 0) report.offline = await offlineCheck(browser);
} finally {
  await browser.close();
  server.close();
}
report.issues = issues;
report.issueCount = issues.length;
report.finishedAt = new Date().toISOString();
fs.mkdirSync(OUT, { recursive: true });
const suffix = ONLY.length === 4 ? '' : '-' + ONLY.join('-');
fs.writeFileSync(path.join(OUT, 'report' + suffix + '.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ static: report.static, pages: report.pages, sheets: report.sheets, interact: report.interact && { lesson: report.interact.lesson, steps: report.interact.steps.map(function (s) { return (s.ok ? 'OK ' : 'FAIL ') + s.name + (s.ok ? '' : ' → ' + s.detail.slice(0, 200)); }) }, offline: report.offline, issueCount: issues.length }, null, 1));
const byType = {};
issues.forEach(function (i) { byType[i.type] = (byType[i.type] || 0) + 1; });
console.log('问题统计：' + JSON.stringify(byType));
if (issues.length) { console.log('前 25 条：'); issues.slice(0, 25).forEach(function (i) { console.log('- [' + i.type + '] ' + i.page + (i.size ? ' @' + i.size : '') + '：' + i.detail.slice(0, 160)); }); }
process.exit(issues.length ? 1 : 0);
