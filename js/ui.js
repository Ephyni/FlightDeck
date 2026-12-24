// Page text, panels and buttons. The cockpit view loads separately, so everything
// here still works if WebGL is unavailable.
import { PILOT, DESTINATIONS } from './content.js';
import { ROUNDS, RESULTS } from './rounds.js';
import { createSound } from './sound.js';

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

// Email and resume links appear only when they are filled in in content.js.
function setContact(a, kind) {
  const value = PILOT[kind];
  a.hidden = !value;
  if (!value) return a;
  if (kind === 'email') a.href = `mailto:${value}`;
  else { a.href = value; a.download = `${PILOT.name} resume.pdf`; }
  return a;
}
document.querySelectorAll('[data-contact]').forEach((a) => setContact(a, a.dataset.contact));

function renderPilot(root) {
  if (PILOT.email || PILOT.resume) {
    const row = el('div', '', 'contact');
    row.append(setContact(el('a', 'Email me', 'primary'), 'email'), setContact(el('a', 'Download resume (PDF)', 'button'), 'resume'));
    root.append(row);
  }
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
  // The address in words too, for anyone whose browser has no mail app set up
  if (PILOT.email) contact.append(' or ', setContact(el('a', PILOT.email), 'email'));
  root.append(job, el('h3', 'Tools used in these projects'), el('p', PILOT.tools.join(', ')), el('h3', 'Contact'), contact);
}

$('#title-role').textContent = `${PILOT.name}, ${PILOT.role.toLowerCase().replace('ai', 'AI')}`;
document.querySelectorAll('.pilot').forEach(renderPilot);

// Quick view: everything on one page, for anyone who would rather read than fly.
for (const d of DESTINATIONS) {
  const p = el('article', '', 'project');
  p.append(el('h4', d.title), el('p', d.kind, 'kind'), el('p', d.lead), factList(el('dl'), d.facts));
  if (d.id !== 'mavis') p.append(el('p', d.note, 'note'));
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
  d.querySelector('.scroll').scrollTop = 0;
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
  openDialog(logbook);
}
$('#open-log').addEventListener('click', openLogbook);

const navButtons = new Map();
for (const d of [{ id: 'cruise', nav: 'Sunset' }, ...DESTINATIONS]) {
  const b = el('button', d.nav);
  b.type = 'button';
  b.addEventListener('click', () => select(d.id));
  $('#hud-destinations').append(b);
  navButtons.set(d.id, b);
}
const mark = (id) => navButtons.forEach((b, k) => b.setAttribute('aria-current', String(k === id)));

/** The picture at the heart of each project panel: its main result, drawn to scale. */
function drawFigure(root, f) {
  const parts = [];
  if (f.big) {
    const p = el('p', '', 'finding');
    p.append(el('strong', f.big), ' ', el('span', f.says));
    parts.push(p);
  }
  parts.push(el('figcaption', f.caption));
  if (f.type === 'bars') {
    const list = el('ul', '', 'bars');
    for (const [name, n] of f.rows) {
      const row = el('li'), track = el('i');
      track.style.setProperty('--share', n / f.of);
      row.append(el('span', name), track, el('b', String(n)));
      list.append(row);
    }
    parts.push(list);
  } else if (f.type === 'grid') {
    const grid = el('div', '', 'photos');
    grid.setAttribute('role', 'img');
    grid.setAttribute('aria-label', `${f.right} right, ${f.total - f.right} wrong`);
    for (let i = 0; i < f.total; i++) grid.append(el('i', '', i < f.right ? 'right' : 'wrong'));
    parts.push(grid);
  } else {
    const list = el('ol', '', 'path');
    f.steps.forEach(([what, tool], i) => {
      const step = el('li', what, i === f.key ? 'key' : '');
      step.append(el('small', tool));
      list.append(step);
    });
    parts.push(list);
  }
  root.replaceChildren(...parts);
}

// Each visit gets a ticket, so an unfinished activity stops when you leave.
let visit = 0;
function say(big = '', small = '') {
  $('#words').classList.toggle('on', Boolean(big));
  if (!big) return;
  $('#words-big').textContent = big;
  $('#words-small').textContent = small;
}
function showResults(d, headline) {
  visit++;
  say('');
  RESULTS[d.id](scene);
  $('#activity').replaceChildren(...(headline ? [el('p', headline, 'outcome')] : []));
  $('#briefing').classList.add('results');
  $('#briefing-about').hidden = false;
  $('#briefing-skip').hidden = true;
  $('#briefing-repo').hidden = false;
  $('#briefing-email').hidden = !PILOT.email;
  $('#briefing').scrollTop = 0;
}
function showBriefing(d) {
  visit++;
  say('');
  $('#briefing').hidden = !d;
  if (!d) return;
  $('#briefing-kind').textContent = d.kind;
  $('#briefing').classList.remove('results');
  $('#briefing-title').textContent = d.short ?? d.title;
  $('#briefing-lead').textContent = d.lead;
  $('#briefing-note').textContent = d.note;
  $('#briefing-repo').href = d.repo;
  factList($('#briefing-facts'), d.facts.filter(([k]) => d.brief.includes(k)));
  drawFigure($('#briefing-figure'), d.figure);
  $('#briefing-about').hidden = true;
  $('#briefing-skip').hidden = false;
  $('#briefing-repo').hidden = true;
  $('#briefing-email').hidden = true;
  $('#briefing-skip').onclick = () => { showResults(d); $('#briefing-title').focus({ preventScroll: true }); };
  const mine = visit;
  const live = (fn) => (...args) => { if (mine === visit) return fn(...args); };
  ROUNDS[d.id]({
    scene,
    say: live(say),
    show: live((...nodes) => {
      const hadFocus = $('#activity').contains(document.activeElement);
      $('#activity').replaceChildren(...nodes);
      if (hadFocus) ($('#activity button') ?? $('#briefing-title')).focus({ preventScroll: true });
    }),
    // Never continues if the visitor has moved on.
    wait: (ms) => new Promise((go) => setTimeout(() => { if (mine === visit) go(); }, ms)),
    finish: live((headline) => showResults(d, headline)),
  });
  $('#briefing-title').focus({ preventScroll: true });
}
$('#briefing-close').addEventListener('click', () => showBriefing(null));

// On small screens the words in the sky sit just under the panel.
new ResizeObserver(() => document.documentElement.style.setProperty('--panel', `${$('#briefing').offsetHeight}px`)).observe($('#briefing'));

let busy = false;
async function select(id, instant = false) {
  if (busy || !scene) return;
  const d = DESTINATIONS.find((x) => x.id === id);
  document.body.classList.remove('intro');
  finishPower(true); // direct links skip the start-up
  scene.enter();
  const target = d ? id : 'cruise';
  showBriefing(null);
  mark(id);
  scene.setSelected(id);
  if (scene.world !== target) {
    busy = true;
    navButtons.forEach((b) => { b.disabled = true; });
    $('#status').textContent = d ? d.arriving : 'Returning to the sunset';
    await scene.travel(target, instant);
    $('#status').textContent = '';
    navButtons.forEach((b) => { b.disabled = false; });
    busy = false;
  }
  history.replaceState(null, '', d ? `#${id}` : location.pathname);
  if (d) showBriefing(d);
}

// Less motion: follows the device setting until the visitor chooses for themselves.
// In the cockpit the buttons are unlabeled controls, so each shows its name when pointed at.
document.querySelectorAll('#hud-power > *, .hud-extra > *').forEach((b) => { b.dataset.name = b.dataset.contact === 'email' && PILOT.email ? `Email ${PILOT.email}` : b.textContent.trim(); });

let calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
try { calm = JSON.parse(localStorage.getItem('fd-calm')) ?? calm; } catch { /* storage may be blocked */ }
function setCalm(on) {
  calm = on;
  $('#calm').setAttribute('aria-pressed', String(on));
  document.body.classList.toggle('calm', on);
  scene?.setCalm(on);
}
setCalm(calm);
$('#calm').addEventListener('click', () => {
  setCalm(!calm);
  try { localStorage.setItem('fd-calm', JSON.stringify(calm)); } catch { /* still works for this visit */ }
});

// Sound starts with the visitor's first click or key press in the cockpit, never before.
const sound = createSound();
let audible = true;
try { audible = JSON.parse(localStorage.getItem('fd-sound')) ?? true; } catch { /* storage may be blocked */ }
const soundButtons = document.querySelectorAll('.toggle-sound');
function setSound(on) {
  audible = on;
  sound.setOn(on);
  soundButtons.forEach((b) => { b.textContent = b.dataset.name = on ? 'Mute' : 'Unmute'; });
  scene?.setSound(on);
}
setSound(audible);
soundButtons.forEach((b) => b.addEventListener('click', () => {
  setSound(!audible);
  try { localStorage.setItem('fd-sound', JSON.stringify(audible)); } catch { /* still works for this visit */ }
}));
for (const type of ['click', 'pointerup', 'keydown']) {
  document.addEventListener(type, () => { if (scene && !document.body.classList.contains('intro')) sound.start(); });
}

// Power-up: MASTER lights the gauges, AVIONICS wakes the GPS.
const powerButton = (name) => $(`[data-switch="${name}"]`);
const powered = { master: false, avionics: false };
function setPower(name, instant) {
  powered[name] = true;
  scene.setPower(name, instant);
  powerButton(name).setAttribute('aria-pressed', 'true');
}
function finishPower(instant) {
  for (const name of ['master', 'avionics']) if (instant || !powered[name]) setPower(name, instant);
  document.body.classList.remove('power');
}
function flip(name) {
  if (!scene || powered[name] || !document.body.classList.contains('power')) return;
  if (name === 'avionics' && !powered.master) { $('#status').textContent = 'Press MASTER first.'; return; }
  setPower(name);
  // Keep keyboard users where they were as buttons change.
  const focused = $('#hud-power').contains(document.activeElement);
  if (name === 'master') {
    powerButton('avionics').disabled = false;
    if (focused) powerButton('avionics').focus();
    $('#status').textContent = 'The gauges are lit. Now press AVIONICS.';
  } else ready(focused);
}
function ready(focused) {
  finishPower(false);
  mark('cruise');
  if (focused) navButtons.get('cruise').focus();
  tell('Drag to fly, or use the arrow keys. Pick a destination on the tablet.');
}
/** Shows a line at the top for a few seconds. */
function tell(text) {
  $('#status').textContent = text;
  setTimeout(() => { if ($('#status').textContent === text) $('#status').textContent = ''; }, 9000);
}
// The radio says EMAIL ME until someone points at it, tabs to it or clicks it.
const radio = { over: false, focused: false, clicked: false, timer: 0 };
const showAddress = () => scene?.showAddress(radio.over || radio.focused || radio.clicked);
{
  const a = $('#hud [data-contact="email"]');
  a.addEventListener('pointerenter', (e) => { radio.over = e.pointerType !== 'touch'; showAddress(); });
  a.addEventListener('pointerleave', () => { radio.over = false; showAddress(); });
  a.addEventListener('focus', () => { radio.focused = a.matches(':focus-visible'); showAddress(); });
  a.addEventListener('blur', () => { radio.focused = false; showAddress(); });
}
// Email links open the visitor's mail app. Many have none set up, so show and copy the address too.
document.addEventListener('click', async (e) => {
  if (!PILOT.email || !e.target.closest('a[href^="mailto:"]')) return;
  tell(PILOT.email);
  radio.clicked = true; showAddress();
  clearTimeout(radio.timer);
  radio.timer = setTimeout(() => { radio.clicked = false; showAddress(); }, 9000);
  try { await navigator.clipboard.writeText(PILOT.email); tell(`${PILOT.email} (copied)`); } catch { /* it is still on screen */ }
});
document.querySelectorAll('[data-switch]').forEach((b) => b.addEventListener('click', () => flip(b.dataset.switch)));
$('#skip-power').addEventListener('click', () => { finishPower(true); ready(true); });

$('#start').addEventListener('click', () => {
  document.body.classList.replace('intro', 'power');
  scene.enter();
  $('#status').textContent = 'It’s dark in here. Press MASTER for the panel lights.';
  powerButton('master').focus({ preventScroll: true });
});
$('#start').disabled = true; // until the cockpit view is ready

function fallback(reason) {
  $('#quick-reason').hidden = false;
  $('#quick-reason').textContent = reason;
  $('#start').hidden = true;
  soundButtons.forEach((b) => { b.hidden = true; });
  openDialog(quick);
}

try {
  const { createScene } = await import('./flight.js');
  scene = await createScene({ canvas: $('#scene'), onSelect: select, onSwitch: flip, calmMotion: calm, sound });
  scene.setSound(audible);
  $('#start').disabled = false;
  const id = location.hash.slice(1);
  // After an auto-refresh in the local preview, go straight back to the same place.
  const resume = Boolean(window.flightdeckDev?.resume);
  if (DESTINATIONS.some((d) => d.id === id)) select(id, resume);
  else if (resume) select('cruise', true);
} catch (err) {
  console.error('Cockpit view unavailable:', err);
  fallback('The cockpit view could not start in this browser, so here is everything on one page.');
}
