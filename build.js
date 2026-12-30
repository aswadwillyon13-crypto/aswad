'use strict';
// Joins content + templates into a static site in dist/. No packages needed.
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const OUT = path.join(ROOT, 'dist');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const site = JSON.parse(read('data/site.json'));
const cats = JSON.parse(read('data/categories.json'));
const links = JSON.parse(read('data/links.json'));
const BASE = (process.env.URL || site.url).replace(/\/$/, '');
const sitemap = [];

const TYPES = {
  review: { dir: 'reviews', label: 'Product Reviews', one: 'Product review', desc: 'Research-based product pages. We say what a product is for, who it suits and what to check, and we tell you we have not tested it.' },
  guide: { dir: 'guides', label: 'Buying Guides', one: 'Buying guide', desc: 'What to look for before you spend money on balcony garden gear.' },
  compare: { dir: 'compare', label: 'Comparisons', one: 'Comparison', desc: 'Two or more options side by side, with the trade-offs in plain words.' },
  blog: { dir: 'blog', label: 'Blog', one: 'How-to', desc: 'How-to articles and answers for balcony gardeners who rent.' }
};

/* ---------- helpers ---------- */
const h = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const niceDate = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
const ld = o => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>';

function write(url, html) {
  const file = path.join(OUT, url, 'index.html');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}

/* ---------- small Markdown reader ---------- */
function inline(s) {
  return h(s)
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (m, t, u) => '<a href="' + u + '"' + (/^https?:/.test(u) ? ' rel="noopener"' : '') + '>' + t + '</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

function linkButton(key) {
  const l = links[key];
  if (!l) throw new Error('Unknown link key in article: ' + key);
  const where = l.network === 'amazon' ? 'Amazon' : 'ClickBank';
  if (!l.url) return '<p class="buy"><span class="btn btn-off">' + h(l.label) + '</span><small>' + where + ' link coming soon</small></p>';
  return '<p class="buy"><a class="btn" href="' + h(l.url) + '" rel="sponsored nofollow noopener" target="_blank">' + h(l.label) + '</a><small>Paid link to ' + where + '</small></p>';
}

function markdown(src) {
  const lines = src.replace(/\r/g, '').split('\n');
  const toc = [];
  let out = '';
  let i = 0;
  const cells = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => inline(c.trim()));
  while (i < lines.length) {
    const l = lines[i];
    let m;
    if (!l.trim()) { i++; continue; }
    if ((m = l.match(/^\{\{link:([a-z0-9-]+)\}\}$/))) { out += linkButton(m[1]); i++; continue; }
    if ((m = l.match(/^(##|###) (.+)$/))) {
      const id = slugify(m[2]);
      if (m[1] === '##') toc.push({ id: id, text: m[2] });
      out += '<h' + m[1].length + ' id="' + id + '">' + inline(m[2]) + '</h' + m[1].length + '>';
      i++; continue;
    }
    if (/^\|/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      out += '<div class="table"><table><thead><tr>' + cells(rows[0]).map(c => '<th scope="col">' + c + '</th>').join('') + '</tr></thead><tbody>' +
        rows.slice(2).map(r => '<tr>' + cells(r).map((c, n) => n ? '<td>' + c + '</td>' : '<th scope="row">' + c + '</th>').join('') + '</tr>').join('') + '</tbody></table></div>';
      continue;
    }
    if (/^> /.test(l)) {
      const q = [];
      while (i < lines.length && /^> /.test(lines[i])) q.push(lines[i++].slice(2));
      out += '<aside class="note"><p>' + inline(q.join(' ')) + '</p></aside>';
      continue;
    }
    const list = /^- /.test(l) ? [/^- /, 'ul'] : /^\d+\. /.test(l) ? [/^\d+\. /, 'ol'] : null;
    if (list) {
      out += '<' + list[1] + '>';
      while (i < lines.length && list[0].test(lines[i])) out += '<li>' + inline(lines[i++].replace(list[0], '')) + '</li>';
      out += '</' + list[1] + '>';
      continue;
    }
    const p = [];
    while (i < lines.length && lines[i].trim() && !/^(#|\||> |- |\d+\. |\{\{)/.test(lines[i])) p.push(lines[i++]);
    if (!p.length) p.push(lines[i++]);
    out += '<p>' + inline(p.join(' ')) + '</p>';
  }
  return { html: out, toc: toc };
}

function load(dir) {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) return [];
  return fs.readdirSync(full).filter(f => f.endsWith('.md')).map(f => {
    const m = read(dir + '/' + f).replace(/\r/g, '').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    if (!m) throw new Error(dir + '/' + f + ' needs details between --- lines');
    const o = { slug: f.slice(0, -3), body: m[2] };
    m[1].split('\n').forEach(line => {
      const n = line.indexOf(':');
      if (n > 0) o[line.slice(0, n).trim()] = line.slice(n + 1).trim();
    });
    return o;
  });
}

/* ---------- shared page template ---------- */
function layout(o) {
  const url = BASE + o.url;
  if (!o.noindex) sitemap.push({ loc: url, date: o.date });
  const title = o.url === '/' ? site.name + ' | ' + site.tagline : o.title + ' | ' + site.name;
  const nav = [['/reviews/', 'Reviews'], ['/guides/', 'Guides'], ['/compare/', 'Compare'], ['/blog/', 'Blog'], ['/about/', 'About'], ['/contact/', 'Contact']];
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + h(title) + '</title><meta name="description" content="' + h(o.desc) + '">' +
    (o.noindex ? '<meta name="robots" content="noindex,follow">' : '<link rel="canonical" href="' + url + '">') +
    '<meta property="og:title" content="' + h(o.title) + '"><meta property="og:description" content="' + h(o.desc) + '"><meta property="og:url" content="' + url + '"><meta property="og:type" content="' + (o.article ? 'article' : 'website') + '"><meta property="og:site_name" content="' + h(site.name) + '"><meta name="twitter:card" content="summary">' +
    '<meta name="theme-color" content="#14302a"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/style.css">' + (o.schema || '') + '</head><body>' +
    '<a class="skip" href="#main">Skip to content</a><header class="top"><div class="wrap bar"><a class="brand" href="/">No-Drill <span>Balcony</span></a>' +
    '<button class="menu" type="button" aria-expanded="false" aria-controls="nav">Menu</button><nav id="nav" aria-label="Main">' +
    '<details class="topics"><summary>Topics</summary><div class="drop">' + cats.map(c => '<div><a class="drop-main" href="/' + c.slug + '/">' + h(c.name) + '</a>' + c.subs.map(s => '<a href="/' + c.slug + '/' + s.slug + '/">' + h(s.name) + '</a>').join('') + '</div>').join('') + '</div></details>' +
    nav.map(n => '<a href="' + n[0] + '"' + (o.url.startsWith(n[0]) ? ' aria-current="page"' : '') + '>' + n[1] + '</a>').join('') +
    '<form class="find" action="/search/" role="search"><label class="vh" for="q">Search the site</label><input id="q" name="q" type="search" placeholder="Search"></form></nav></div></header>' +
    '<main id="main">' + o.body + '</main>' +
    '<footer class="foot"><div class="wrap"><div class="foot-grid"><div><strong>' + h(site.name) + '</strong><p>' + h(site.description) + '</p></div>' +
    '<div><strong>Topics</strong>' + cats.map(c => '<a href="/' + c.slug + '/">' + h(c.name) + '</a>').join('') + '</div>' +
    '<div><strong>Site</strong><a href="/about/">About</a><a href="/contact/">Contact</a><a href="/privacy-policy/">Privacy Policy</a><a href="/affiliate-disclosure/">Affiliate Disclosure</a></div></div>' +
    '<p class="legal">' + h(site.amazonDisclosure) + ' ' + h(site.clickbankDisclosure) + '</p><p class="legal">&copy; ' + new Date().getFullYear() + ' ' + h(site.owner) + '</p></div></footer><script src="/app.js" defer></script></body></html>';
}

function crumbs(items) {
  return {
    html: '<nav class="crumbs" aria-label="Breadcrumb">' + items.map((x, n) => n === items.length - 1 ? '<span aria-current="page">' + h(x[0]) + '</span>' : '<a href="' + x[1] + '">' + h(x[0]) + '</a>').join(' / ') + '</nav>',
    ld: ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((x, n) => ({ '@type': 'ListItem', position: n + 1, name: x[0], item: BASE + x[1] })) })
  };
}

const rows = list => '<ul class="rows">' + list.map(a => '<li><a href="' + a.url + '">' + h(a.title) + '</a><p>' + h(a.description) + '</p><small>' + a.kind.one + ', ' + a.minutes + ' min read</small></li>').join('') + '</ul>';
const empty = '<p class="empty">Nothing here yet. Articles for this section are being written. Until then, try <a href="/blog/">the blog</a> or <a href="/search/">search</a>.</p>';

/* ---------- load content ---------- */
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.cpSync(path.join(ROOT, 'static'), OUT, { recursive: true });

const articles = load('content/articles').filter(a => a.draft !== 'true').map(a => {
  ['title', 'description', 'type', 'category', 'date'].forEach(k => { if (!a[k]) throw new Error(a.slug + '.md is missing "' + k + '"'); });
  a.kind = TYPES[a.type];
  a.cat = cats.find(c => c.slug === a.category);
  if (!a.kind || !a.cat) throw new Error(a.slug + '.md has an unknown type or category');
  a.sub = a.cat.subs.find(s => s.slug === a.subcategory);
  if (a.subcategory && !a.sub) throw new Error(a.slug + '.md has an unknown subcategory');
  a.url = '/' + a.kind.dir + '/' + a.slug + '/';
  a.minutes = Math.max(1, Math.round(a.body.split(/\s+/).length / 220));
  a.updated = a.updated || a.date;
  return a;
}).sort((x, y) => y.date.localeCompare(x.date) || (Number(x.order) || 99) - (Number(y.order) || 99));

/* ---------- article pages ---------- */
articles.forEach(a => {
  const md = markdown(a.body);
  const paid = a.body.includes('{{link:');
  const trail = [['Home', '/'], [a.cat.name, '/' + a.cat.slug + '/']];
  if (a.sub) trail.push([a.sub.name, '/' + a.cat.slug + '/' + a.sub.slug + '/']);
  trail.push([a.title, a.url]);
  const c = crumbs(trail);
  const score = b => (b.subcategory && b.subcategory === a.subcategory ? 2 : 0) + (b.category === a.category ? 1 : 0);
  const related = articles.filter(b => b !== a).sort((x, y) => score(y) - score(x)).slice(0, 3);
  const untested = a.type !== 'blog' ? '<p class="how">This page is based on published information, not hands-on testing.</p>' : '';
  write(a.url, layout({
    title: a.title, desc: a.description, url: a.url, article: true, date: a.updated,
    schema: c.ld + ld({ '@context': 'https://schema.org', '@type': 'Article', headline: a.title, description: a.description, datePublished: a.date, dateModified: a.updated, author: { '@type': 'Person', name: site.owner, url: BASE + '/about/' }, publisher: { '@type': 'Organization', name: site.name }, mainEntityOfPage: BASE + a.url }),
    body: '<div class="wrap">' + c.html + '<article class="article"><header><h1>' + h(a.title) + '</h1><p class="lead">' + h(a.description) + '</p><p class="by">By <a href="/about/">' + h(site.owner) + '</a>, updated <time datetime="' + a.updated + '">' + niceDate(a.updated) + '</time></p>' +
      (paid ? '<p class="disclose">' + h(site.amazonDisclosure) + ' ' + h(site.clickbankDisclosure) + ' <a href="/affiliate-disclosure/">How this works</a></p>' : '') + untested + '</header>' +
      (md.toc.length > 2 ? '<nav class="toc" aria-label="On this page"><strong>On this page</strong><ol>' + md.toc.map(t => '<li><a href="#' + t.id + '">' + h(t.text) + '</a></li>').join('') + '</ol></nav>' : '') +
      '<div class="prose">' + md.html + '</div></article>' + (related.length ? '<section class="related"><h2>Read next</h2>' + rows(related) + '</section>' : '') + '</div>'
  }));
});

/* ---------- lists: types, categories, subcategories ---------- */
function listPage(url, title, desc, list, trail, extra) {
  const c = crumbs(trail);
  write(url, layout({ title: title, desc: desc, url: url, noindex: !list.length, schema: c.ld, body: '<div class="wrap">' + c.html + '<header class="list-head"><h1>' + h(title) + '</h1><p class="lead">' + h(desc) + '</p></header>' + (extra || '') + (list.length ? rows(list) : empty) + '</div>' }));
}
Object.keys(TYPES).forEach(k => {
  const t = TYPES[k];
  listPage('/' + t.dir + '/', t.label, t.desc, articles.filter(a => a.type === k), [['Home', '/'], [t.label, '/' + t.dir + '/']]);
});
cats.forEach(c => {
  const u = '/' + c.slug + '/';
  const chips = '<ul class="chips">' + c.subs.map(s => '<li><a href="' + u + s.slug + '/">' + h(s.name) + '</a></li>').join('') + '</ul>';
  listPage(u, c.name, c.desc, articles.filter(a => a.cat === c), [['Home', '/'], [c.name, u]], chips);
  c.subs.forEach(s => listPage(u + s.slug + '/', s.name, s.desc, articles.filter(a => a.sub === s && a.cat === c), [['Home', '/'], [c.name, u], [s.name, u + s.slug + '/']]));
});

/* ---------- fixed pages ---------- */
load('content/pages').forEach(p => {
  const u = '/' + p.slug + '/';
  const body = p.body.replace(/\{\{email\}\}/g, '[' + site.email + '](mailto:' + site.email + ')');
  write(u, layout({ title: p.title, desc: p.description, url: u, date: p.updated, body: '<div class="wrap"><article class="article"><header><h1>' + h(p.title) + '</h1></header><div class="prose">' + markdown(body).html + '</div></article></div>' }));
});

/* ---------- home, search, 404 ---------- */
write('/', layout({
  title: site.name, desc: site.description, url: '/',
  schema: ld({ '@context': 'https://schema.org', '@type': 'WebSite', name: site.name, url: BASE + '/' }),
  body: '<section class="hero"><div class="wrap hero-in"><h1>Grow a balcony garden. Keep your deposit.</h1><p>Plain advice for renters: planters, stands and plants that need no drill, no wall screws and leave no marks to explain when you move out.</p><p><a class="btn" href="/blog/start-balcony-garden-renting/">Start with the basics</a></p></div><img src="/hero.svg" alt="" width="1200" height="260"></section>' +
    '<div class="wrap"><section><h2>Latest articles</h2>' + rows(articles.slice(0, 6)) + '</section><section><h2>Browse by topic</h2><div class="cats">' +
    cats.map(c => '<div><h3><a href="/' + c.slug + '/">' + h(c.name) + '</a></h3><p>' + h(c.desc) + '</p><p class="subs">' + c.subs.map(s => '<a href="/' + c.slug + '/' + s.slug + '/">' + h(s.name) + '</a>').join(', ') + '</p></div>').join('') + '</div></section>' +
    '<section class="promise"><h2>What you can expect here</h2><p>We do not test products, and we never pretend to. Product pages are built from published specifications and gardening guidance, and they say so. There are no invented reviews or star ratings.</p><p><a href="/about/">More about this site</a></p></section></div>'
}));
write('/search/', layout({ title: 'Search', desc: 'Search every article on ' + site.name + '.', url: '/search/', noindex: true, body: '<div class="wrap"><header class="list-head"><h1>Search</h1></header><form class="big-find" action="/search/" role="search"><label for="sq">What are you looking for?</label><div><input id="sq" name="q" type="search"><button class="btn" type="submit">Search</button></div></form><p id="count" role="status"></p><ul class="rows" id="results"></ul><noscript><p>Search needs JavaScript. You can also <a href="/blog/">browse the blog</a>.</p></noscript></div>' }));
fs.writeFileSync(path.join(OUT, '404.html'), layout({ title: 'Page not found', desc: 'This page does not exist.', url: '/404/', noindex: true, body: '<div class="wrap"><header class="list-head"><h1>Page not found</h1><p class="lead">The page may have moved. Try <a href="/search/">search</a> or go <a href="/">home</a>.</p></header></div>' }));

/* ---------- search index, sitemap, robots ---------- */
fs.writeFileSync(path.join(OUT, 'search.json'), JSON.stringify(articles.map(a => ({ t: a.title, d: a.description, u: a.url, k: a.kind.one + ', ' + a.minutes + ' min read', c: a.cat.name + ' ' + (a.sub ? a.sub.name : ''), x: a.body.replace(/\{\{.*?\}\}|\]\([^)]*\)|[#*|>\[\]]/g, ' ').replace(/\s+/g, ' ').toLowerCase() }))));
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + sitemap.map(s => '<url><loc>' + h(s.loc) + '</loc>' + (s.date ? '<lastmod>' + s.date + '</lastmod>' : '') + '</url>').join('\n') + '\n</urlset>\n');
fs.writeFileSync(path.join(OUT, 'robots.txt'), 'User-agent: *\nAllow: /\n\nSitemap: ' + BASE + '/sitemap.xml\n');
console.log('Built ' + articles.length + ' articles, ' + sitemap.length + ' pages in the sitemap.');
