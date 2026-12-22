// Page text, panels and buttons. The 3D scene loads separately, so everything
// here still works if WebGL or the 3D library is unavailable.
import { PILOT, DESTINATIONS } from './content.js';

const $ = (s) => document.querySelector(s);
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
const link = (href, text) => {
  const a = el('a', text);
  a.href = href; a.target = '_blank'; a.rel = 'noopener';
  return a;
};
const factList = (dl, facts) => {
  dl.replaceChildren(...facts.map(([k, v]) => {
    const row = el('div');
    row.append(el('dt', k), el('dd', v));
    return row;
  }));
  return dl;
};

function renderPilot(root) {
  root.append(el('p', `${PILOT.name}. ${PILOT.role}.`, 'role'), el('p', `Focus: ${PILOT.focus}.`));
  const job = el('div', '', PILOT.isPlaceholder ? 'placeholder' : '');
  if (PILOT.isPlaceholder) job.append(el('strong', 'Placeholder: job summary not written yet'));
  job.append(el('p', PILOT.summary));
  for (const e of PILOT.experience) {
    const row = el('div', '', 'entry');
    const body = el('div');
    body.append(el('h4', e.what), el('p', e.detail));
    row.append(el('span', e.when), body);
    job.append(row);
  }
  const contact = el('p');
  contact.append(link(PILOT.github, 'github.com/Ephyni'));
  root.append(job, el('h3', 'Tools used in these projects'), el('p', PILOT.tools.join(', ')), el('h3', 'Contact'), contact);
}

$('#title-role').textContent = `${PILOT.name}, ${PILOT.role.toLowerCase().replace('ai', 'AI')}`;
document.querySelectorAll('.pilot').forEach(renderPilot);
for (const d of DESTINATIONS) {
  const p = el('article', '', 'project');
  p.append(el('h4', d.title), el('p', d.lead), factList(el('dl'), d.facts));
  if (d.id === 'hangar') p.append(el('p', 'Final project for an IBM Skills Network course.'));
  p.append(link(d.repo, 'View on GitHub'));
  $('#quick-projects').append(p);
}

let scene = null;
let opener = null;
const quick = $('#quick');
const logbook = $('#logbook');

function openDialog(d) {
  opener = document.activeElement;
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
for (const d of [quick, logbook]) {
  d.querySelector('.close').addEventListener('click', () => d.close());
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  d.addEventListener('close', () => { scene?.setLogbook(false); opener?.focus?.(); });
}
document.querySelectorAll('.open-quick').forEach((b) => b.addEventListener('click', () => openDialog(quick)));

function openLogbook() {
  if (logbook.open || quick.open) return;
  scene?.setLogbook(true);
  setTimeout(() => openDialog(logbook), scene ? 520 : 0);
}
$('#open-log').addEventListener('click', openLogbook);

const navButtons = new Map();
for (const d of [{ id: 'cruise', gps: 'Dusk sky' }, ...DESTINATIONS]) {
  const names = { hangar: 'Aircraft damage', mavis: 'MAVIS', storm: 'Sycophancy eval' };
  const b = el('button', names[d.id] ?? d.gps);
  b.type = 'button';
  b.addEventListener('click', () => select(d.id));
  $('#hud-destinations').append(b);
  navButtons.set(d.id, b);
}
const mark = (id) => navButtons.forEach((b, k) => b.setAttribute('aria-current', String(k === id)));

function showBriefing(d) {
  $('#briefing').hidden = !d;
  if (!d) return;
  $('#briefing-world').textContent = d.world;
  $('#briefing-title').textContent = d.title;
  $('#briefing-lead').textContent = d.lead;
  $('#briefing-note').textContent = d.note;
  $('#briefing-repo').href = d.repo;
  factList($('#briefing-facts'), d.facts);
  $('#briefing-title').focus({ preventScroll: true });
}
$('#briefing-close').addEventListener('click', () => showBriefing(null));

let busy = false;
async function select(id) {
  if (busy || !scene) return;
  const d = DESTINATIONS.find((x) => x.id === id);
  document.body.classList.remove('intro');
  scene.enter();
  if (d && !d.ready) { mark(id); scene.setSelected(id); showBriefing(d); return; }
  const target = d ? id : 'cruise';
  showBriefing(null);
  mark(id);
  scene.setSelected(id);
  if (scene.world !== target) {
    busy = true;
    navButtons.forEach((b) => { b.disabled = true; });
    $('#status').textContent = d ? `Jumping to ${d.world.toLowerCase()}` : 'Returning to the dusk sky';
    await scene.travel(target);
    $('#status').textContent = '';
    navButtons.forEach((b) => { b.disabled = false; });
    busy = false;
  }
  history.replaceState(null, '', d ? `#${id}` : location.pathname);
  if (d) showBriefing(d);
}

$('#start').addEventListener('click', () => {
  document.body.classList.remove('intro');
  mark('cruise');
  scene?.enter();
  $('#status').textContent = 'Drag to look around. Pick a destination on the GPS.';
  setTimeout(() => { if (!busy) $('#status').textContent = ''; }, 6000);
});

function fallback(reason) {
  $('#quick-reason').hidden = false;
  $('#quick-reason').textContent = reason;
  $('#start').hidden = true;
  openDialog(quick);
}

try {
  const { createScene } = await import('./main.js');
  scene = await createScene({ canvas: $('#scene'), fade: $('#fade'), onSelect: select, onLogbook: openLogbook });
  const id = location.hash.slice(1);
  if (DESTINATIONS.some((d) => d.id === id)) select(id);
} catch (err) {
  console.error('3D scene unavailable:', err);
  fallback('The 3D cockpit could not start in this browser, so here is everything on one page.');
}
