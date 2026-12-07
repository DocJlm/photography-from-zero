// tools/lib/md.mjs — 极简 Markdown 渲染（零依赖），支持标题、段落、列表、引用、表格、代码块、图片、链接与站内引用
export function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function parseFrontMatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) {
      const k = line.slice(0, i).trim();
      let v = line.slice(i + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      meta[k] = v;
    }
  }
  return { meta, body: text.slice(m[0].length) };
}

export function inline(s, ctx) {
  const tokens = [];
  const tok = (html) => { tokens.push(html); return '\u0000T' + (tokens.length - 1) + '\u0000'; };
  s = String(s);
  s = s.replace(/`([^`]+)`/g, function (_, c) { return tok('<code>' + esc(c) + '</code>'); });
  s = s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, function (m, ref, label) {
    const idx = ref.indexOf(':');
    const type = idx > 0 ? ref.slice(0, idx).trim() : 'lesson';
    const id = idx > 0 ? ref.slice(idx + 1).trim() : ref.trim();
    const url = ctx && ctx.resolve ? ctx.resolve(type, id) : '#';
    return tok('<a href="' + url + '">' + esc((label || id).trim()) + '</a>');
  });
  s = esc(s);
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, function (m, alt, src) {
    let u = src;
    if (/^img:/.test(u)) u = ((ctx && ctx.prefix) || '') + 'assets/img/diagrams/' + u.slice(4);
    return '<img src="' + u + '" alt="' + alt + '" loading="lazy" decoding="async">';
  });
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, t, h) {
    const ext = /^https?:/.test(h);
    return '<a href="' + h + '"' + (ext ? ' target="_blank" rel="noopener"' : '') + '>' + t + '</a>';
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  s = s.replace(/\u0000T(\d+)\u0000/g, function (m, i) { return tokens[+i]; });
  return s;
}

export function md(src, ctx) {
  const lines = String(src).replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  const linkify = (s) => inline(s, ctx);
  const isList = (l) => /^\s*([-*+]|\d+\.)\s+/.test(l);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (/^```/.test(line.trim())) {
      const lang = line.trim().slice(3).trim();
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) { buf.push(lines[i]); i++; }
      i++;
      const code = buf.join('\n');
      if (lang === 'svg' || lang === 'html') {
        const safe = code.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '');
        out.push('<figure class="diagram">' + safe + '</figure>');
      } else if (lang === 'quiz') {
        /* 由构建脚本单独解析 */
      } else {
        out.push('<pre><code>' + esc(code) + '</code></pre>');
      }
      continue;
    }
    let m;
    if ((m = /^(#{2,4})\s+(.*)$/.exec(line))) {
      const lv = m[1].length;
      out.push('<h' + lv + '>' + linkify(m[2]) + '</h' + lv + '>');
      i++; continue;
    }
    if (/^#\s+/.test(line)) { out.push('<h2>' + linkify(line.replace(/^#\s+/, '')) + '</h2>'); i++; continue; }
    if (/^(---+|\*\*\*+)$/.test(line.trim())) { out.push('<hr>'); i++; continue; }
    if (line.indexOf('|') >= 0 && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const parseRow = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = parseRow(line);
      i += 2;
      const body = [];
      while (i < lines.length && lines[i].indexOf('|') >= 0 && lines[i].trim()) { body.push(parseRow(lines[i])); i++; }
      out.push('<div class="table-wrap"><table><thead><tr>' + head.map((c) => '<th>' + linkify(c) + '</th>').join('') +
        '</tr></thead><tbody>' + body.map((r) => '<tr>' + r.map((c) => '<td>' + linkify(c) + '</td>').join('') + '</tr>').join('') +
        '</tbody></table></div>');
      continue;
    }
    if (/^>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^>\s?/, '')); i++; }
      out.push('<blockquote>' + md(buf.join('\n'), ctx) + '</blockquote>');
      continue;
    }
    if (isList(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items = [];
      let cur = null;
      while (i < lines.length && isList(lines[i])) {
        const mm = /^(\s*)([-*+]|\d+\.)\s+(.*)$/.exec(lines[i]);
        if (mm[1].length >= 2 && cur) cur.sub.push(mm[3]);
        else { cur = { text: mm[3], sub: [] }; items.push(cur); }
        i++;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push('<' + tag + '>' + items.map(function (it) {
        return '<li>' + linkify(it.text) + (it.sub.length ? '<ul>' + it.sub.map((s) => '<li>' + linkify(s) + '</li>').join('') + '</ul>' : '') + '</li>';
      }).join('') + '</' + tag + '>');
      continue;
    }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|>\s?|---+$)/.test(lines[i]) && !isList(lines[i])) {
      buf.push(lines[i].trim()); i++;
    }
    if (buf.length) out.push('<p>' + linkify(buf.join(' ')) + '</p>');
  }
  return out.join('\n');
}

export function stripMd(src) {
  return String(src)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, function (m, ref, label) { return label || ref; })
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^[#>*\-\d.]+\s+/gm, '')
    .replace(/[*_`|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
