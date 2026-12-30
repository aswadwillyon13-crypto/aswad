// Mobile menu, topics menu and site search. No tracking, no cookies.
document.documentElement.classList.add('js');

const menu = document.querySelector('.menu');
const nav = document.getElementById('nav');
menu.addEventListener('click', () => {
  const open = nav.classList.toggle('open');
  menu.setAttribute('aria-expanded', open);
});

const topics = document.querySelector('.topics');
document.addEventListener('click', e => { if (!topics.contains(e.target)) topics.open = false; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') topics.open = false; });

const results = document.getElementById('results');
if (results) {
  const box = document.getElementById('sq');
  const count = document.getElementById('count');
  let index = [];

  const show = () => {
    const words = box.value.toLowerCase().split(/\s+/).filter(Boolean);
    results.textContent = '';
    if (!words.length) { count.textContent = ''; return; }
    const hits = index.map(a => {
      const title = a.t.toLowerCase();
      const near = (a.d + ' ' + a.c).toLowerCase();
      let score = 0;
      for (const w of words) {
        const s = (title.includes(w) ? 10 : 0) + (near.includes(w) ? 4 : 0) + (a.x.includes(w) ? 1 : 0);
        if (!s) return { a, score: 0 };
        score += s;
      }
      return { a, score };
    }).filter(r => r.score).sort((x, y) => y.score - x.score);

    count.textContent = hits.length ? hits.length + (hits.length === 1 ? ' result' : ' results') : 'No articles match that. Try one simpler word, such as "pots" or "shade".';
    for (const { a } of hits) {
      const li = document.createElement('li');
      const link = document.createElement('a');
      const p = document.createElement('p');
      const kind = document.createElement('small');
      link.href = a.u; link.textContent = a.t;
      p.textContent = a.d; kind.textContent = a.k;
      li.append(link, p, kind);
      results.append(li);
    }
  };

  box.value = new URLSearchParams(location.search).get('q') || '';
  fetch('/search.json').then(r => r.json()).then(data => { index = data; show(); })
    .catch(() => { count.textContent = 'Search could not load. Please refresh the page.'; });
  box.addEventListener('input', show);
}
