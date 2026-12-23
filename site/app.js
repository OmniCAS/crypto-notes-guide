// Theme switch, the filter on the full list, and the current-section highlight in the contents.
function toggleTheme() {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
  try { localStorage.setItem('theme', root.dataset.theme); } catch (e) {}
}
function filterRows(q) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  for (const tr of document.querySelectorAll('table.notes tbody tr')) tr.hidden = !words.every(w => tr.dataset.q.includes(w));
}
// keep the current note visible in the contents column
const cur = document.querySelector('.toc a.cur');
const side = document.querySelector(".side"); if (cur && side) side.scrollTop = cur.offsetTop - side.clientHeight / 2;
document.addEventListener('click', e => { if (document.body.classList.contains('toc-open') && !e.target.closest('.side, .menu')) document.body.classList.remove('toc-open'); });
// open a folded file when the address points at it
function openTarget() { const el = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1))); if (el && el.tagName === 'DETAILS') { el.open = true; el.scrollIntoView(); } }
addEventListener('hashchange', openTarget); openTarget();
