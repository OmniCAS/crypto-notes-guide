// Checks on the built site (run after scripts/build.mjs): every note has a page, internal links resolve, guides have the
// five sections, the Chinese layer covers every note.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const notes = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/notes.json'), 'utf8')).filter(n => n.id !== '000000');
const pages = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (f.endsWith('.html')) pages.push(p); } })(DIST);

test('every note has a page', () => {
  for (const n of notes) assert.ok(fs.existsSync(path.join(DIST, 'n', n.id, 'index.html')), n.id);
});

test('internal links and images resolve', () => {
  const bad = [];
  for (const file of pages) {
    const html = fs.readFileSync(file, 'utf8');
    for (const [, attr, url] of html.matchAll(/\s(href|src)="([^"]+)"/g)) {
      if (/^([a-z]+:|#|\/\/)/i.test(url)) continue;
      let target = path.resolve(path.dirname(file), decodeURIComponent(url.split('#')[0].split('?')[0]));
      if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
      if (!fs.existsSync(target)) bad.push(`${path.relative(DIST, file)} -> ${url}`);
    }
  }
  assert.deepEqual(bad.slice(0, 20), []);
});

test('guides have the five sections and front matter', () => {
  const want = ['它问什么', '它的回答', '关键想法', 'Lean 做到了哪一步', '怎么看这个结论'];
  for (const f of fs.readdirSync(path.join(ROOT, 'guides')).filter(f => /^\d{6}\.md$/.test(f))) {
    const src = fs.readFileSync(path.join(ROOT, 'guides', f), 'utf8');
    const fm = src.match(/^---\n([\s\S]*?)\n---/);
    assert.ok(fm, `${f}: front matter`);
    assert.match(fm[1], new RegExp(`^id: "?${f.slice(0, 6)}"?$`, 'm'), `${f}: id`);
    assert.match(fm[1], /^title: .+$/m, `${f}: title`);
    assert.match(fm[1], /^status: (draft|checked)$/m, `${f}: status`);
    const heads = [...src.matchAll(/^## (.+)$/gm)].map(m => m[1].trim());
    assert.deepEqual(heads, want, `${f}: sections`);
  }
});

test('guides avoid the banned constructions', () => {
  for (const f of fs.readdirSync(path.join(ROOT, 'guides'), {recursive: true}).filter(f => f.endsWith('.md'))) {
    const src = fs.readFileSync(path.join(ROOT, 'guides', f), 'utf8');
    for (const s of src.split(/[。！？\n]/)) assert.ok(!/不是[^，。；]*，?而是/.test(s), `${f}: “不是…而是” in: ${s.slice(0, 40)}`);
  }
});

test('Chinese titles and lines cover every note', () => {
  const zh = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/zh.json'), 'utf8'));
  const missing = notes.filter(n => !zh.notes?.[n.id]?.title || !zh.notes?.[n.id]?.line).map(n => n.id);
  assert.deepEqual(missing, []);
});
