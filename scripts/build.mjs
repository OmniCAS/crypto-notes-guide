// Build the static site into dist/: home, introduction, four group pages, one page per note, the full list, about.
// Inputs: data/*.json (scripts/extract.py), data/zh.json (Chinese titles and lines), guides/*.md (the guides), site/.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import MarkdownIt from 'markdown-it';
import katex from 'katex';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist'), OUT = path.join(ROOT, `.dist-build-${process.pid}`);   // built aside, then swapped in
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const has = p => fs.existsSync(path.join(ROOT, p));
const J = p => JSON.parse(read(p));

const NOTES = J('data/notes.json'), UP = J('data/upstream.json'), INDEX = J('data/index.json'), G = J('site/groups.json');
const ZH = has('data/zh.json') ? J('data/zh.json') : {notes: {}, sections: {}, pages: {}};
const byId = Object.fromEntries(NOTES.map(n => [n.id, n]));
const GH = `https://github.com/${UP.repository}`, C = UP.commit, C7 = C.slice(0, 7);
const gh = (p, dir = false) => `${GH}/${dir ? 'tree' : 'blob'}/${C}/${p}`;
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const tex = (s, display) => katex.renderToString(s, {displayMode: display, throwOnError: false, output: 'html', strict: 'ignore'});

// ------------------------------------------------------------------ guides (front matter + Markdown)
function frontMatter(src) {
  const m = src.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return [{}, src];
  const meta = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (!kv) continue;
    let v = kv[2].trim();
    if (v.startsWith('[')) v = v.slice(1, -1).split(',').map(x => x.trim()).filter(Boolean);
    else v = v.replace(/^["']|["']$/g, '');
    meta[kv[1]] = v;
  }
  return [meta, src.slice(m[0].length)];
}
const GUIDES = {};
for (const f of has('guides') ? fs.readdirSync(path.join(ROOT, 'guides')) : []) {
  const m = f.match(/^(\d{6})\.md$/);
  if (!m) continue;
  const [meta, body] = frontMatter(read(`guides/${f}`));
  GUIDES[m[1]] = {meta, body};
}
const guideOf = id => GUIDES[id];
const zhTitle = n => guideOf(n.id)?.meta.title || ZH.notes[n.id]?.title || n.title;
const zhLine = n => guideOf(n.id)?.meta.summary || ZH.notes[n.id]?.line || '';
const zhSection = s => ZH.sections?.[s] || s;

// ------------------------------------------------------------------ Markdown
const md = new MarkdownIt({html: true, linkify: true, typographer: false});
const slug = h => h.trim().toLowerCase().replace(/<[^>]+>/g, '').replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '');
md.core.ruler.push('heading_ids', state => {
  for (let i = 0; i < state.tokens.length; i++) if (state.tokens[i].type === 'heading_open') state.tokens[i].attrSet('id', slug(state.tokens[i + 1].content));
});
const fence = md.renderer.rules.fence;
md.renderer.rules.fence = (tokens, i, o, env, self) => tokens[i].info.trim() === 'math' ? tex(tokens[i].content, true) : fence(tokens, i, o, env, self);
// Upstream links: other notes go to their page here, the index pages to the group pages, the rest to GitHub at the pinned commit.
function mapHref(href, env) {
  if (!href || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('#') || !env?.base) return href;
  const [p0, frag] = href.split('#');
  if (!p0) return href;
  const p = path.posix.normalize(env.base + p0);
  const hash = frag ? `#${frag}` : '';
  let m;
  if ((m = p.match(/^notes\/(\d{6})-[^/]+\/?(README\.md)?$/))) return `${env.up}n/${m[1]}/${hash}`;
  if ((m = p.match(/^notes\/000017-[^/]+\/(encryption|cryptography|mathematics)\.md$/))) return `${env.up}g/${m[1]}/${hash}`;
  if (/^notes\/000017-[^/]+\/INDEX\.md$/.test(p)) return `${env.up}all/`;
  if ((m = p.match(/^notes\/((\d{6})-[^/]+)\/(.+\.md)$/)) && m[3] !== 'README.md' && has(`data/upstream/${p}`)) return `${env.up}n/${m[2]}/#f-${m[3]}`;
  if (/^(README\.md)?$/.test(p) || p === '.') return `${env.up}about/`;
  return gh(p.replace(/\/$/, ''), p.endsWith('/') || !/\.[a-z0-9]+$/i.test(p)) + hash;
}
const linkOpen = md.renderer.rules.link_open || ((t, i, o, e, s) => s.renderToken(t, i, o));
md.renderer.rules.link_open = (tokens, i, o, env, self) => {
  const t = tokens[i], href = t.attrGet('href'), to = mapHref(href, env);
  t.attrSet('href', to);
  if (/^https?:/.test(to)) { t.attrSet('target', '_blank'); t.attrSet('rel', 'noopener'); }
  return linkOpen(tokens, i, o, env, self);
};
function assetSrc(src, env) {
  if (!src || /^[a-z]+:/i.test(src) || !env?.base) return src;
  const p = path.posix.normalize(env.base + src);
  return has(`data/upstream/${p}`) ? `${env.up}up/${p}` : `https://raw.githubusercontent.com/${UP.repository}/${C}/${p}`;
}
/** Upstream Markdown: math is $`x`$ inline and ```math blocks (GitHub's syntax). */
function renderUpstream(src, env) {
  let html = md.render(src, env);
  html = html.replace(/\$<code>([\s\S]*?)<\/code>\$/g, (_, x) => tex(unesc(x), false));
  html = html.replace(/<img([^>]*?)\ssrc="([^"]+)"/g, (_, a, s) => `<img${a} src="${assetSrc(s, env)}" loading="lazy"`);
  return html;
}
/** An English title from a README heading: inline Markdown and $`math`$. */
const enTitle = s => md.renderInline(s || '').replace(/\$<code>([\s\S]*?)<\/code>\$/g, (_, x) => tex(unesc(x), false));
const plain = s => String(s || '').replace(/\$`([^`]*)`\$/g, '$1').replace(/[*_`]/g, '');
/** Our Markdown: $…$ and $$…$$. */
function renderGuide(src, env = {}) {
  const math = [];
  const keep = (s, display) => { math.push(tex(s, display)); return `MATHPH${math.length - 1}X`; };
  src = src.replace(/\$\$([\s\S]+?)\$\$/g, (_, x) => keep(x.trim(), true));
  src = src.replace(/(^|[^\\$])\$([^$\n]+?)\$/g, (_, pre, x) => pre + keep(x, false));
  let html = md.render(src, env);
  html = html.replace(/<p>MATHPH(\d+)X<\/p>/g, (_, i) => `<div class="math-display">${math[+i]}</div>`);
  html = html.replace(/MATHPH(\d+)X/g, (_, i) => math[+i]);
  html = html.replace(/\[(\d{6})\]/g, (all, id) => byId[id] ? `<a class="ref" href="${env.up || ''}n/${id}/" title="${esc(zhTitle(byId[id]))}">${id}</a>` : all);
  return html;
}

// ------------------------------------------------------------------ structure
const ORDER = G.order;
function sectionsOf(key) {
  if (key === 'applied') return G.groups.applied.sections.map(s => ({title: s.title, en: s.en, notes: s.notes, intro: []}));
  const pg = INDEX.find(p => p.page === key);
  return pg.sections.filter(s => s.notes.length).map(s => ({title: zhSection(s.title), en: s.title, notes: s.notes, intro: s.intro}));
}
const SECTIONS = Object.fromEntries(ORDER.map(k => [k, sectionsOf(k)]));
const groupNotes = key => SECTIONS[key].flatMap(s => s.notes);
const sectionOf = id => { for (const k of ORDER) for (const s of SECTIONS[k]) if (s.notes.includes(id)) return [k, s]; return [null, null]; };
for (const k of ORDER) for (const id of groupNotes(k)) if (!byId[id]) throw new Error(`unknown note ${id} in ${k}`);
const counted = ORDER.reduce((a, k) => a + groupNotes(k).length, 0);
const THEORY = NOTES.filter(n => ['encryption', 'cryptography', 'mathematics'].includes(n.group));
const loose = THEORY.filter(n => !sectionOf(n.id)[0]);
if (loose.length) throw new Error(`notes in no section: ${loose.map(n => n.id)}`);
const guided = Object.keys(GUIDES).sort();
const total = NOTES.filter(n => /^\d{6}$/.test(n.id) && n.id !== '000000').length;

// ------------------------------------------------------------------ page shell
const SITE = 'crypto-notes 导读';
function toc(up, cur = {}) {
  const parts = [`<a class="toc-top${cur.page === 'intro' ? ' cur' : ''}" href="${up}intro/">导言</a>`];
  for (const k of ORDER) {
    const g = G.groups[k], open = cur.group === k;
    const secs = SECTIONS[k].map(s => {
      const so = open && cur.section === s.en;
      const items = s.notes.map(id => `<a class="toc-note${cur.note === id ? ' cur' : ''}" href="${up}n/${id}/"><span class="num">${id.slice(3)}</span>${esc(zhTitle(byId[id]))}${GUIDES[id] ? '<i class="has-guide" title="有导读"></i>' : ''}</a>`).join('');
      return `<details${so ? ' open' : ''}><summary>${esc(s.title)} <span class="count">${s.notes.length}</span></summary>${items}</details>`;
    }).join('');
    parts.push(`<details class="toc-group g-${g.color}"${open ? ' open' : ''}><summary><span class="dot"></span>${g.name} · ${esc(g.short)} <span class="count">${groupNotes(k).length}</span></summary>
      <a class="toc-overview${cur.page === 'group' && open ? ' cur' : ''}" href="${up}g/${k}/">本组概览</a>${secs}</details>`);
  }
  parts.push(`<a class="toc-top${cur.page === 'all' ? ' cur' : ''}" href="${up}all/">全部笔记</a>`, `<a class="toc-top${cur.page === 'about' ? ' cur' : ''}" href="${up}about/">关于本站</a>`);
  return `<nav class="toc" aria-label="目录">${parts.join('')}</nav>`;
}
function shell({out, title, body, cur = {}, aside = '', wide = false, home = false}) {
  const depth = out.split('/').length - 1, up = '../'.repeat(depth);
  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}${title === SITE ? '' : ` · ${SITE}`}</title>
<meta name="description" content="Anthropic 公开的 crypto-notes 仓库（222 篇署名 Claude 的密码学与理论计算机笔记）的中文导读：按它自己的索引分组，逐篇解读，原文与仓库文件并排。">
<link rel="stylesheet" href="${up}assets/katex/katex.min.css"><link rel="stylesheet" href="${up}assets/style.css">
<script>try{const t=localStorage.getItem('theme');if(t)document.documentElement.dataset.theme=t}catch(e){}</script>
</head><body class="${home ? 'home' : ''}">
<header class="topbar"><button class="menu" aria-label="目录" onclick="document.body.classList.toggle('toc-open')">☰</button>
<a class="brand" href="${up}"><b>crypto-notes</b> 导读</a>
<nav class="top-nav"><a href="${up}intro/">导言</a><a href="${up}g/encryption/">四组笔记</a><a href="${up}all/">全部笔记</a><a href="${up}about/">关于</a></nav>
<span class="spacer"></span><a class="upstream" href="${GH}/tree/${C}" target="_blank" rel="noopener">原仓库 <code>${C7}</code></a>
<button class="theme" aria-label="切换深浅色" onclick="toggleTheme()">◐</button></header>
<div class="layout${home ? ' layout-home' : ''}${aside ? ' has-aside' : ''}${wide ? ' wide' : ''}">
${home ? '' : `<aside class="side">${toc(up, cur)}</aside>`}
<main class="main">${body(up)}</main>
${aside ? `<aside class="rail">${aside(up)}</aside>` : ''}
</div>
<footer class="foot">笔记出自 <a href="${GH}" target="_blank" rel="noopener">github.com/${UP.repository}</a>（提交 <code>${C7}</code>，${UP.date}），署名 Claude，作者称之为粗糙的工作笔记、按原样公开，以 MIT 或 CC0 授权。导读为本站所写（<a href="https://github.com/OmniCAS/crypto-notes-guide" target="_blank" rel="noopener">源码</a>），其中的结论都是笔记的主张。</footer>
<script src="${up}assets/app.js"></script>
</body></html>
`;
  const file = path.join(OUT, out);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, html);
}
const chip = (n, up) => { const [k] = sectionOf(n.id); const g = G.groups[k] || {}; return `<span class="chip g-${g.color || 'grey'}">${n.id}</span>`; };
function card(id, up, {starter = false} = {}) {
  const n = byId[id], gd = GUIDES[id];
  return `<a class="card${starter ? ' starter' : ''}${gd ? ' guided' : ''}" href="${up}n/${id}/">
    <span class="card-id">${id}${gd ? '<span class="badge">导读</span>' : ''}</span>
    <span class="card-title">${esc(zhTitle(n))}</span><span class="card-en">${enTitle(n.title)}</span>
    ${zhLine(n) ? `<span class="card-line">${esc(zhLine(n))}</span>` : ''}</a>`;
}

// ------------------------------------------------------------------ the grid (all notes at a glance)
function grid(up) {
  const cells = NOTES.filter(n => n.id !== '000000').map(n => {
    const [k] = sectionOf(n.id), g = G.groups[k];
    return `<a class="cell g-${g ? g.color : 'grey'}${GUIDES[n.id] ? ' guided' : ''}" href="${up}n/${n.id}/" title="${n.id} ${esc(zhTitle(n))}"></a>`;
  }).join('');
  const legend = ORDER.map(k => `<span><i class="sw g-${G.groups[k].color}"></i>${G.groups[k].name === '应用' ? '应用' : `${G.groups[k].name}：${G.groups[k].short}`} ${groupNotes(k).length}</span>`).join('') +
    `<span><i class="sw g-grey"></i>目录与其他 ${total - counted}</span><span><i class="sw ring"></i>已有导读 ${guided.length}</span>`;
  return `<div class="grid-wrap"><div class="grid">${cells}</div><div class="legend">${legend}</div></div>`;
}

// ------------------------------------------------------------------ pages
function homePage() {
  const starters = ['000018', '000019', '000020', '000021'];
  shell({out: 'index.html', title: SITE, home: true, body: up => `
  <section class="hero">
    <p class="eyebrow">Anthropic · 2026 年 12 月公开</p>
    <h1>crypto-notes 导读</h1>
    <p class="lede">两百多篇署名 Claude 的密码学与理论计算机笔记，每篇附论文、代码和 Lean 证明。这里按仓库自己的索引分组，逐篇用中文讲清它问什么、答了什么、能信到哪一步；原文和仓库文件就在旁边。</p>
    <div class="stats"><div><b>${total}</b><span>篇笔记</span></div><div><b>16</b><span>篇应用</span></div><div><b>${counted - 16}</b><span>篇理论，分三组</span></div><div><b>约 2,058 万</b><span>行 Lean 证明代码</span></div><div><b>${guided.length}</b><span>篇已有导读</span></div></div>
    <p class="cta"><a class="btn" href="${up}intro/">从导言开始</a><a class="btn ghost" href="${up}all/">浏览全部笔记</a></p>
  </section>
  <section class="band"><h2>两百多篇，一眼看全</h2><p class="muted">每个格子是一篇笔记，颜色是它所在的组；点进去就是那一篇。</p>${grid(up)}</section>
  <section class="band"><h2>四组笔记</h2><div class="doors">${ORDER.map(k => { const g = G.groups[k];
    return `<a class="door g-${g.color}" href="${up}g/${k}/"><span class="door-k">${g.name} · ${groupNotes(k).length} 篇</span><span class="door-q">${esc(g.question)}</span><span class="door-en">${esc(g.en)}</span></a>`; }).join('')}</div></section>
  <section class="band"><h2>先读这几篇</h2><p class="muted">第一组“公钥加密需要什么”的四篇入门笔记，也是本站最先写导读的部分。</p><div class="cards">${starters.map(id => card(id, up, {starter: true})).join('')}</div></section>
  <section class="band two"><div><h2>怎么看这些笔记</h2><p>仓库自己说，这是粗糙的工作笔记，按原样公开，不接受 PR 和 issue。Lean 证明保证的是：从它写下的定义出发，结论成立。定义是不是我们以为的意思，要自己读。几篇自称解决了著名难题的笔记，本站一律写作“笔记声称”，等人读懂、核实。</p></div>
    <div><h2>本站怎么更新</h2><p>脚本从上游仓库拉取新提交，列出新增和改动的笔记，只重写这些篇的导读。当前对应上游提交 <a href="${GH}/tree/${C}"><code>${C7}</code></a>（${UP.date}）。</p><p><a href="${up}about/">关于本站 →</a></p></div></section>`});
}

function docPage(out, title, file, cur) {
  const [meta, src] = frontMatter(read(file));
  shell({out, title: meta.title || title, cur, body: up => `<article class="doc"><h1>${esc(meta.title || title)}</h1>${renderGuide(src, {up})}</article>`});
}

function groupPage(k) {
  const g = G.groups[k], secs = SECTIONS[k], pg = INDEX.find(p => p.page === k);
  const guideFile = `guides/_groups/${k}.md`;
  const intro = has(guideFile) ? frontMatter(read(guideFile))[1] : (ZH.pages?.[k]?.intro || '');
  const enIntro = pg ? pg.intro.map(p => renderUpstream(p, {base: `notes/${byId['000017'].slug}/`, up: '../../'})).join('') : '';
  shell({out: `g/${k}/index.html`, title: `${g.name} · ${g.short}`, cur: {group: k, page: 'group'}, body: up => `
  <header class="page-head g-${g.color}"><p class="eyebrow">${g.name} · ${groupNotes(k).length} 篇</p><h1>${esc(g.question)}</h1><p class="en-title">${esc(g.en)}</p></header>
  <div class="doc">${renderGuide(intro, {up})}</div>
  ${enIntro ? `<details class="orig"><summary>原文：索引页的开头（${esc(pg.title)}）</summary><div class="upstream-md">${enIntro}</div></details>` : ''}
  ${secs.map(s => `<section class="sec" id="${esc(s.en)}"><h2>${esc(s.title)} <span class="en">${esc(s.en)}</span></h2>
    ${s.intro?.length ? `<details class="orig small"><summary>原文导语</summary><div class="upstream-md">${s.intro.map(p => renderUpstream(p, {base: `notes/${byId['000017'].slug}/`, up})).join('')}</div></details>` : ''}
    <div class="cards">${s.notes.map(id => card(id, up, {starter: byId[id].starter})).join('')}</div></section>`).join('')}`});
}

function fileRows(n, {compact = false} = {}) {
  return n.files.map(e => {
    const p = `notes/${n.slug}/${e.name}`;
    const what = e.dir ? `${e.n} 个文件${e.lean ? `，其中 Lean ${e.lean}` : ''}` : (e.name.endsWith('.pdf') ? '论文 PDF' : e.name === 'README.md' ? '说明（下文）' : '');
    const local = !e.dir && e.name.endsWith('.md') && has(`data/upstream/${p}`) ? (e.name === 'README.md' ? '#readme' : `#f-${esc(e.name)}`) : null;
    return `<a class="frow" href="${local || gh(p, e.dir)}"${local ? '' : ' target="_blank" rel="noopener"'}><span class="ficon ${e.dir ? 'dir' : 'file'}"></span><span class="fname">${esc(e.name)}</span>${compact ? '' : `<span class="fwhat">${what}</span>`}</a>`;
  }).join('');
}
function notePage(n) {
  const [k, sec] = sectionOf(n.id), g = G.groups[k] || {name: n.id === '000017' ? '目录' : '其他', short: '', color: 'grey'};
  const gd = GUIDES[n.id], list = k ? groupNotes(k) : [], i = list.indexOf(n.id);
  const prev = i > 0 ? byId[list[i - 1]] : null, next = i >= 0 && i < list.length - 1 ? byId[list[i + 1]] : null;
  const base = `notes/${n.slug}/`;
  const readme = has(`data/upstream/${base}README.md`) ? read(`data/upstream/${base}README.md`).replace(/^#[^\n]*\n+(By Claude\.\n+)?/, '') : '';
  const others = n.md.filter(f => f !== 'README.md' && !(n.id === '000017' && /^(INDEX|encryption|cryptography|mathematics)\.md$/.test(f)));
  const heads = gd ? [...gd.body.matchAll(/^## (.+)$/gm)].map(m => m[1]) : [];
  shell({out: `n/${n.id}/index.html`, title: `${n.id} ${zhTitle(n)}`, cur: {group: k, section: sec?.en, note: n.id}, body: up => `
  <nav class="crumbs">${k ? `<a href="${up}g/${k}/">${g.name}${g.short ? ` · ${esc(g.short)}` : ''}</a> / <a href="${up}g/${k}/#${encodeURIComponent(sec.en)}">${esc(sec.title)}</a> / ` : ''}<span>${n.id}</span></nav>
  <header class="note-head g-${g.color}"><span class="chip g-${g.color}">${n.id}</span><h1>${esc(zhTitle(n))}</h1><p class="en-title">${enTitle(n.title)}</p>
    <p class="meta">署名 Claude · ${n.file_count} 个文件${n.lean_files ? ` · Lean 文件 ${n.lean_files}` : ''}${n.pdf.map(f => ` · <a href="${gh(base + f)}" target="_blank" rel="noopener">论文 PDF</a>`).join('')} · <a href="${gh(base.slice(0, -1), true)}" target="_blank" rel="noopener">在 GitHub 上看</a></p></header>
  ${zhLine(n) ? `<p class="summary">${esc(zhLine(n))}</p>` : ''}
  ${gd ? `<article class="doc guide" id="guide"><p class="status ${gd.meta.status === 'checked' ? 'ok' : ''}">${gd.meta.status === 'checked' ? '导读已核对' : '导读草稿 · 待核对'}</p>${gd.meta.sources ? `<details class="sources"><summary>依据 ${[].concat(gd.meta.sources).length} 个文件</summary>${[].concat(gd.meta.sources).map(f => `<code>${esc(f)}</code>`).join(' ')}</details>` : ''}${renderGuide(gd.body, {up})}</article>`
       : `<p class="pending">这篇的导读还没写。下面是它在索引页上的介绍，以及仓库里的原文。</p>`}
  ${n.blurb ? `<section class="blurb" id="blurb"><h2>索引页上怎么介绍它</h2><div class="upstream-md">${renderUpstream(n.blurb, {base: `notes/${byId['000017'].slug}/`, up})}</div></section>` : ''}
  <section class="repo" id="repo"><h2>仓库里的这一篇</h2>
    <div class="ghbox"><div class="ghbar"><span class="path">notes / <b>${esc(n.slug)}</b></span><a href="${gh(base.slice(0, -1), true)}" target="_blank" rel="noopener">GitHub ↗</a></div>
      <div class="files">${fileRows(n)}</div>
      ${readme ? `<div class="readme" id="readme"><div class="readme-h">README.md</div><div class="upstream-md">${renderUpstream(readme, {base, up})}</div></div>` : ''}</div>
    ${others.length ? `<h3 class="more-h">这一篇里的其他说明文件</h3>${others.map(f => { const b = base + (f.includes('/') ? f.replace(/[^/]+$/, '') : '');
      return `<details class="mdfile" id="f-${esc(f)}"><summary><span class="ficon file"></span>${esc(f)}</summary><div class="upstream-md">${renderUpstream(read(`data/upstream/${base}${f}`), {base: b, up})}</div></details>`; }).join('')}` : ''}
  </section>
  <nav class="pager">${prev ? `<a href="${up}n/${prev.id}/"><span>上一篇</span>${prev.id} ${esc(zhTitle(prev))}</a>` : '<span></span>'}${next ? `<a class="next" href="${up}n/${next.id}/"><span>下一篇</span>${next.id} ${esc(zhTitle(next))}</a>` : ''}</nav>`,
  aside: up => `<div class="rail-box"><h3>页内</h3>${gd ? heads.map(h => `<a href="#${esc(slug(h))}">${esc(h)}</a>`).join('') : ''}${n.blurb ? '<a href="#blurb">索引页上的介绍</a>' : ''}<a href="#repo">仓库与原文</a>${others.map(f => `<a class="sub" href="#f-${esc(f)}">${esc(f)}</a>`).join('')}</div>
    <div class="rail-box"><h3>本篇文件</h3><div class="files compact">${fileRows(n, {compact: true})}</div></div>`});
}

function allPage() {
  const rows = NOTES.filter(n => n.id !== '000000').map(n => {
    const [k, s] = sectionOf(n.id), g = G.groups[k];
    return `<tr data-q="${esc(`${n.id} ${zhTitle(n)} ${plain(n.title)} ${zhLine(n)} ${s ? s.title + ' ' + s.en : ''}`.toLowerCase())}">
      <td><a href="../n/${n.id}/">${n.id}</a></td><td><a href="../n/${n.id}/">${esc(zhTitle(n))}</a><div class="en">${enTitle(n.title)}</div></td>
      <td><span class="tag g-${g ? g.color : 'grey'}">${g ? (g.name === '应用' ? '应用' : g.name) : '其他'}</span>${s ? `<div class="en">${esc(s.title)}</div>` : ''}</td><td>${GUIDES[n.id] ? '<span class="badge">导读</span>' : ''}</td></tr>`;
  }).join('');
  shell({out: 'all/index.html', title: '全部笔记', cur: {page: 'all'}, wide: true, body: up => `
  <header class="page-head"><h1>全部笔记</h1><p class="muted">${total} 篇，按编号排列。可以按编号、中英文标题或小节筛选。</p></header>
  ${grid(up)}
  <input class="filter" type="search" placeholder="筛选：如 LWE、门限、下界、000142" oninput="filterRows(this.value)">
  <table class="notes"><thead><tr><th>编号</th><th>标题</th><th>组 · 小节</th><th></th></tr></thead><tbody>${rows}</tbody></table>`});
}

// ------------------------------------------------------------------ write
fs.rmSync(OUT, {recursive: true, force: true});
fs.mkdirSync(path.join(OUT, 'assets'), {recursive: true});
for (const f of ['style.css', 'app.js']) fs.copyFileSync(path.join(ROOT, 'site', f), path.join(OUT, 'assets', f));
fs.cpSync(path.join(ROOT, 'node_modules/katex/dist/katex.min.css'), path.join(OUT, 'assets/katex/katex.min.css'));
fs.cpSync(path.join(ROOT, 'node_modules/katex/dist/fonts'), path.join(OUT, 'assets/katex/fonts'), {recursive: true});
fs.cpSync(path.join(ROOT, 'data/upstream'), path.join(OUT, 'up'), {recursive: true, filter: s => fs.statSync(s).isDirectory() || !/\.md$|LICENSE/.test(s)});
homePage();
docPage('intro/index.html', '导言', 'guides/_intro.md', {page: 'intro'});
docPage('about/index.html', '关于本站', 'guides/_about.md', {page: 'about'});
ORDER.forEach(groupPage);
NOTES.filter(n => n.id !== '000000').forEach(notePage);
allPage();
fs.writeFileSync(path.join(OUT, 'site.json'), JSON.stringify({upstream: UP, notes: total, guides: guided}, null, 1));
const OLD = path.join(ROOT, `.dist-old-${process.pid}`);
if (fs.existsSync(DIST)) fs.renameSync(DIST, OLD);
fs.renameSync(OUT, DIST);
fs.rmSync(OLD, {recursive: true, force: true});
console.log(`dist: ${total} notes, ${guided.length} guides (${guided.join(' ')}), upstream ${C7}`);
