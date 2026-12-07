#!/usr/bin/env node
// tools/image.mjs — 检索可自由使用的真实照片，生成候选联系表；选定后下载到本地并登记来源与许可
// 用法：
//   node tools/image.mjs search "<英文检索词>" [--source commons|openverse|both] [--limit 8] [--quality] [--slug 目录名]
//   node tools/image.mjs pick <课时id> <候选编号> [--slug 目录名]
//   node tools/image.mjs pick --use <用途键> --out <相对 src/assets/img 的路径> <候选编号> [--slug 目录名]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cleanAuthor } from './credits.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, '.cache', 'candidates');
const IMG_ROOT = path.join(ROOT, 'src', 'assets', 'img');
const CREDIT_DIR = path.join(ROOT, 'content', 'credits');
const UA = 'PhotoLearnSiteBuilder/1.0 (educational static site; contact: 1952199902@qq.com)';
const SITE = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'site.json'), 'utf8'));

function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'query'; }
function stripHtml(s) {
  return String(s || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}
function licenseOk(name) {
  const n = String(name || '').toLowerCase().trim();
  if (!n) return false;
  if (n.indexOf('sa') >= 0 || n.indexOf('nc') >= 0 || n.indexOf('nd') >= 0 || n.indexOf('fair') >= 0) return false;
  return n.indexOf('cc0') >= 0 || n.indexOf('public domain') >= 0 || n === 'pdm' || /^cc by( |-|$)/.test(n) || n === 'cc by';
}
function licenseLabel(license, version) {
  const l = String(license || '').toLowerCase();
  if (l === 'cc0') return 'CC0 ' + (version || '1.0');
  if (l === 'pdm') return 'Public Domain Mark ' + (version || '1.0');
  if (l === 'by') return 'CC BY ' + (version || '');
  return license;
}
async function getJSON(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json' } });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
  return res.json();
}
async function download(url, file) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error('下载失败 HTTP ' + res.status + ' ' + url);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(file, buf);
  return buf.length;
}

async function commonsQuery(q, limit) {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrsearch', q);
  url.searchParams.set('gsrnamespace', '6');
  url.searchParams.set('gsrlimit', String(limit));
  url.searchParams.set('prop', 'imageinfo');
  url.searchParams.set('iiprop', 'url|extmetadata|size|mime');
  url.searchParams.set('iiurlwidth', '400');
  url.searchParams.set('format', 'json');
  let data;
  try { data = await getJSON(url); } catch (e) { console.error('Commons 检索失败: ' + e.message); return []; }
  const pages = (data.query && data.query.pages) || {};
  const out = [];
  for (const k of Object.keys(pages)) {
    const p = pages[k];
    const ii = p.imageinfo && p.imageinfo[0];
    if (!ii) continue;
    const em = ii.extmetadata || {};
    const lic = stripHtml(em.LicenseShortName && em.LicenseShortName.value);
    if (!licenseOk(lic)) continue;
    if (ii.mime !== 'image/jpeg' && ii.mime !== 'image/png') continue;
    if (!ii.width || ii.width < 1200 || !ii.height || ii.height < 700) continue;
    out.push({
      provider: 'Wikimedia Commons', id: p.title, title: p.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, ''),
      author: cleanAuthor(stripHtml(em.Artist && em.Artist.value) || stripHtml(em.Credit && em.Credit.value) || '佚名'),
      source: ii.descriptionurl, license: lic, licenseUrl: stripHtml(em.LicenseUrl && em.LicenseUrl.value) || '',
      width: ii.width, height: ii.height, thumb: ii.thumburl, full: ''
    });
  }
  return out;
}

async function searchCommons(query, limit, quality) {
  const words = query.trim().split(/\s+/);
  const out = []; const seen = {}; const used = [];
  const add = function (list, q) { list.forEach(function (c) { if (!seen[c.id]) { seen[c.id] = true; c.matched = q; out.push(c); } }); };
  for (let n = words.length; n >= 1 && out.length < limit; n--) {
    const v = words.slice(0, n).join(' ');
    const steps = [
      v + ' filetype:bitmap haswbstatement:P275=Q6938433',
      v + ' filetype:bitmap haswbstatement:P6216=Q19652',
      v + ' filetype:bitmap' + (quality ? ' deepcat:"Quality images"' : '')
    ];
    for (const s of steps) {
      if (out.length >= limit) break;
      const before = out.length;
      add(await commonsQuery(s, limit), v);
      if (out.length > before && used.indexOf(v) < 0) used.push(v);
    }
  }
  return { list: out.slice(0, limit), used: used };
}

async function openverseQuery(q, limit) {
  const url = new URL('https://api.openverse.org/v1/images/');
  url.searchParams.set('q', q);
  url.searchParams.set('license', 'cc0,pdm,by');
  url.searchParams.set('page_size', String(limit));
  url.searchParams.set('mature', 'false');
  url.searchParams.set('extension', 'jpg');
  let data;
  try { data = await getJSON(url); } catch (e) { console.error('Openverse 检索失败: ' + e.message); return []; }
  const out = [];
  for (const r of data.results || []) {
    if (!licenseOk(r.license)) continue;
    if (!r.width || r.width < 1000 || !r.height || r.height < 600) continue;
    out.push({
      provider: 'Openverse / ' + (r.source || ''), id: r.id, title: r.title || '未命名',
      author: cleanAuthor(r.creator || '佚名'), source: r.foreign_landing_url || r.url,
      license: licenseLabel(r.license, r.license_version), licenseUrl: r.license_url || '',
      width: r.width, height: r.height, thumb: r.thumbnail || r.url, full: r.url
    });
  }
  return out;
}

async function searchOpenverse(query, limit) {
  const words = query.trim().split(/\s+/);
  for (let n = words.length; n >= Math.max(1, words.length - 2); n--) {
    const v = words.slice(0, n).join(' ');
    const list = await openverseQuery(v, limit);
    if (list.length) { list.forEach(function (c) { c.matched = v; }); return { list: list, used: [v] }; }
  }
  return { list: [], used: [] };
}

async function commonsFull(title) {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('titles', title);
  url.searchParams.set('prop', 'imageinfo');
  url.searchParams.set('iiprop', 'url|size');
  url.searchParams.set('iiurlwidth', '1200');
  url.searchParams.set('format', 'json');
  const data = await getJSON(url);
  const pages = (data.query && data.query.pages) || {};
  for (const k of Object.keys(pages)) {
    const ii = pages[k].imageinfo && pages[k].imageinfo[0];
    if (ii && ii.thumburl) return ii.thumburl;
  }
  throw new Error('找不到 Commons 原图: ' + title);
}

function sipsSize(file) {
  const out = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { encoding: 'utf8' });
  const w = /pixelWidth:\s*(\d+)/.exec(out);
  const h = /pixelHeight:\s*(\d+)/.exec(out);
  return { w: w ? +w[1] : 0, h: h ? +h[1] : 0 };
}

async function makeSheet(dir, cands) {
  const cells = cands.map(function (c) {
    const name = String(c.n).padStart(2, '0') + '.jpg';
    return '<figure><img src="' + name + '" alt=""><figcaption><b>#' + c.n + '</b> ' +
      c.title.replace(/</g, '&lt;') + '<br>' + c.author.replace(/</g, '&lt;') + ' · ' + c.license + ' · ' + c.width + '×' + c.height + ' · ' + c.provider + '</figcaption></figure>';
  }).join('');
  const html = '<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:12px;font:13px/1.35 -apple-system,sans-serif;background:#fff;color:#111}' +
    '.g{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}figure{margin:0}img{width:100%;height:200px;object-fit:cover;display:block;background:#eee}' +
    'figcaption{padding:4px 2px;font-size:12px}</style><div class="g">' + cells + '</div>';
  fs.writeFileSync(path.join(dir, 'sheet.html'), html);
  const puppeteer = (await import('puppeteer-core')).default;
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1400, height: 900 });
    await page.goto('file://' + path.join(dir, 'sheet.html'), { waitUntil: 'load' });
    await page.screenshot({ path: path.join(dir, 'sheet.jpg'), type: 'jpeg', quality: 82, fullPage: true });
  } finally { await browser.close(); }
}

async function cmdSearch(args) {
  const query = args.positional[0];
  if (!query) { console.error('请给出检索词（建议英文）'); process.exit(1); }
  const source = args.source || 'both';
  const limit = parseInt(args.limit || '6', 10);
  const dirName = args.slug || slug(query);
  const dir = path.join(CACHE, dirName);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  let cands = [];
  if (source === 'commons' || source === 'both') {
    const r = await searchCommons(query, limit, !!args.quality);
    cands = cands.concat(r.list);
    if (r.used.length && r.used[0] !== query) console.log('Commons 查不到完整检索词，已放宽为：' + r.used.join(' / '));
  }
  if (source === 'openverse' || source === 'both') {
    const r = await searchOpenverse(query, limit);
    cands = cands.concat(r.list);
    if (r.used.length && r.used[0] !== query) console.log('Openverse 查不到完整检索词，已放宽为：' + r.used.join(' / '));
  }
  if (!cands.length) { console.log('没有找到符合条件的照片（仅接受 CC0、公有领域、CC BY）。换一组英文检索词再试。'); process.exit(0); }
  for (let i = 0; i < cands.length; i++) {
    cands[i].n = i + 1;
    const file = path.join(dir, String(cands[i].n).padStart(2, '0') + '.jpg');
    try { await download(cands[i].thumb, file); } catch (e) { console.error('#' + cands[i].n + ' 缩略图下载失败: ' + e.message); }
  }
  fs.writeFileSync(path.join(dir, 'candidates.json'), JSON.stringify(cands, null, 2) + '\n');
  await makeSheet(dir, cands);
  console.log('候选 ' + cands.length + ' 张，联系表：' + path.join(dir, 'sheet.jpg'));
  cands.forEach(function (c) {
    console.log('#' + c.n + ' | ' + c.provider + ' | ' + c.title.slice(0, 48) + ' | ' + c.author.slice(0, 28) + ' | ' + c.license + ' | ' + c.width + 'x' + c.height);
  });
  console.log('用 Read 工具查看联系表，选好后执行：node tools/image.mjs pick <课时id> <编号> --slug ' + dirName);
}

function stageOfLesson(id) {
  for (const st of SITE.stages) for (const ls of st.lessons) if (ls.id === id) return st.id;
  return null;
}

async function cmdPick(args) {
  const n = parseInt(args.positional[args.positional.length - 1], 10);
  const dirName = args.slug;
  if (!dirName || !n) { console.error('用法：pick <课时id> <编号> --slug <目录名>，或 pick --use <键> --out <路径> <编号> --slug <目录名>'); process.exit(1); }
  const dir = path.join(CACHE, dirName);
  const cands = JSON.parse(fs.readFileSync(path.join(dir, 'candidates.json'), 'utf8'));
  const c = cands.find(function (x) { return x.n === n; });
  if (!c) { console.error('没有编号 #' + n); process.exit(1); }
  if (!licenseOk(c.license)) { console.error('许可不允许使用: ' + c.license); process.exit(1); }
  let key; let relOut; let creditFile;
  if (args.use) {
    key = args.use;
    relOut = args.out || (key + '.jpg');
    creditFile = 'site.json';
  } else {
    key = args.positional[0];
    const stage = stageOfLesson(key);
    if (!stage) { console.error('未知课时 id: ' + key); process.exit(1); }
    relOut = 'lessons/' + key + '.jpg';
    creditFile = stage + '.json';
  }
  const outFile = path.join(IMG_ROOT, relOut);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  let full = c.full;
  if (!full) full = await commonsFull(c.id);
  const tmp = path.join(dir, 'full-' + n + '.bin');
  const bytes = await download(full, tmp);
  const size = sipsSize(tmp);
  const argsSips = ['-s', 'format', 'jpeg', '-s', 'formatOptions', '82'];
  if (size.w > 1200) argsSips.push('--resampleWidth', '1200');
  argsSips.push(tmp, '-o', outFile);
  execFileSync('sips', argsSips, { stdio: 'ignore' });
  const finalSize = sipsSize(outFile);
  fs.rmSync(tmp, { force: true });
  const entry = {
    lesson: args.use ? undefined : key, use: args.use ? key : undefined,
    file: relOut, title: c.title, author: c.author, source: c.source,
    license: c.license, licenseUrl: c.licenseUrl || undefined, provider: c.provider,
    width: finalSize.w, height: finalSize.h, retrieved: new Date().toISOString().slice(0, 10)
  };
  const cf = path.join(CREDIT_DIR, creditFile);
  fs.mkdirSync(CREDIT_DIR, { recursive: true });
  let arr = [];
  if (fs.existsSync(cf)) { try { arr = JSON.parse(fs.readFileSync(cf, 'utf8')); } catch (e) { arr = []; } }
  const k = args.use ? 'use' : 'lesson';
  arr = arr.filter(function (x) { return x[k] !== key; });
  arr.push(entry);
  arr.sort(function (a, b) { return String(a[k]).localeCompare(String(b[k])); });
  fs.writeFileSync(cf, JSON.stringify(arr, null, 2) + '\n');
  console.log('已保存 ' + path.relative(ROOT, outFile) + '（' + finalSize.w + 'x' + finalSize.h + '，' + Math.round(fs.statSync(outFile).size / 1024) + ' KB），已登记到 content/credits/' + creditFile);
  console.log('来源：' + c.source + ' ｜ 作者：' + c.author + ' ｜ 许可：' + c.license);
  void bytes;
}

function parseArgs(argv) {
  const out = { positional: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.indexOf('--') === 0) { const k = a.slice(2); const next = argv[i + 1]; if (next === undefined || next.indexOf('--') === 0) out[k] = true; else { out[k] = next; i++; } }
    else out.positional.push(a);
  }
  return out;
}

const argv = process.argv.slice(2);
const cmd = argv[0];
const args = parseArgs(argv.slice(1));
if (cmd === 'search') await cmdSearch(args);
else if (cmd === 'pick') await cmdPick(args);
else { console.log('用法：node tools/image.mjs search "<检索词>" [--source commons|openverse|both] [--limit 6] [--quality] [--slug 名称]\n      node tools/image.mjs pick <课时id> <编号> --slug <名称>'); }
