/**
 * 관련 칼럼을 고리로 돌려 건다 — 모든 글이 링크를 고르게 받게.
 *
 *   node scripts/link-ring.mjs          바뀔 수만 센다
 *   node scripts/link-ring.mjs --write  고친다
 *
 * 왜
 *   2026-12-28 들어오는 링크를 세 보니 1~2개뿐인 글이 283편 중 211편(75%)이었다.
 *   관련 칼럼이 글 쓸 때 정해지는데, 모델은 늘 같은 대표 글 몇 편을 고른다.
 *   받는 글이 안 생긴다. 구글은 그런 장을 거의 안 긁는다.
 *   같은 기간 링크가 촘촘한 울산은 노출 3,050회, 여기는 750회였다.
 *
 * 하는 일
 *   같은 분야(criminal/civil/divorce) 글을 날짜순으로 줄 세우고,
 *   각 글의 "함께 보면 좋은 칼럼" 에 제 뒤에 오는 4편을 더한다.
 *   글쓴이가 고른 링크는 그대로 둔다 — 지우지 않고 뒤에 붙인다(최대 6개).
 *   사이트맵에 있는 글(=발행된 글)만 건다. 예약 글을 걸면 404 가 난다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BLOG = path.join(ROOT, 'blog');
const WRITE = process.argv.includes('--write');
const RING = 4;
const MAX = 6;

const sm = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
const live = new Set([...sm.matchAll(/<loc>[^<]*\/blog\/([^<\/]+?)(?:\.html)?<\/loc>/g)].map((m) => { try { return decodeURIComponent(m[1]); } catch { return m[1]; } }));

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

const posts = fs.readdirSync(BLOG)
  .filter((f) => f.endsWith('.html') && f !== 'index.html')
  .map((f) => {
    const slug = f.replace(/\.html$/, '');
    const html = fs.readFileSync(path.join(BLOG, f), 'utf8');
    const h1 = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || slug;
    const date = (html.match(/"datePublished":\s*"([^"]+)"/) || [])[1] || '';
    const cat = ['criminal', 'civil', 'divorce'].includes(slug.split('-')[0]) ? slug.split('-')[0] : 'etc';
    return { f, slug, html, title: unesc(h1.replace(/<[^>]+>/g, '').trim()), date, cat };
  })
  .filter((p) => live.has(p.slug));

const groups = {};
for (const p of posts) (groups[p.cat] ||= []).push(p);
for (const g of Object.values(groups)) g.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));

let changed = 0;
for (const g of Object.values(groups)) {
  g.forEach((p, i) => {
    const card = p.html.match(/<div class="related-card">[\s\S]*?<\/div>/);
    if (!card) return;
    const have = [...card[0].matchAll(/<a href="([^"]+)">([\s\S]*?)<\/a>/g)]
      .map((m) => ({ href: m[1], label: unesc(m[2].replace(/\s*→\s*$/, '')) }));
    const seen = new Set([`/blog/${p.slug}`, ...have.map((x) => x.href)]);
    const add = [];
    for (let s = 1; s < g.length && add.length < RING; s += 1) {
      const q = g[(i + s) % g.length];
      const href = `/blog/${q.slug}`;
      if (seen.has(href)) continue;
      seen.add(href);
      add.push({ href, label: q.title });
    }
    const links = [...have, ...add].slice(0, MAX);
    const next = `<div class="related-card"><b>함께 보면 좋은 칼럼</b>${links
      .map((r) => `<a href="${esc(r.href)}">${esc(r.label)} →</a>`).join('')}</div>`;
    if (next === card[0]) return;
    changed += 1;
    if (WRITE) fs.writeFileSync(path.join(BLOG, p.f), p.html.replace(card[0], next));
  });
}
console.log(`발행 ${posts.length}편 · ${WRITE ? '고친' : '고칠'} 글 ${changed}편`);
