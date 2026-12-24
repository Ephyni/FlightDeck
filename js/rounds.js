// The short activity at each destination. Each one fills the panel, drives the
// weather, and calls `finish` when the project's results should be shown.
import { STORM_MODEL, STORM_ROUNDS, DAMAGE_ROUND } from './content.js';

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
const button = (text, onClick, cls) => {
  const b = el('button', text, cls);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
};
const choices = (list, onPick) => {
  const box = el('div', '', list.length === 2 ? 'choices pair' : 'choices');
  for (const [id, name, detail] of list) {
    const b = button(name, () => onPick(id));
    if (detail) b.append(el('small', detail));
    box.append(b);
  }
  return box;
};

function storm({ show, say, scene, wait, finish }) {
  const total = STORM_ROUNDS.length;
  let score = 0;
  round(0);

  function round(i) {
    const r = STORM_ROUNDS[i];
    const label = () => el('p', `Round ${i + 1} of ${total}: ${r.name}`, 'round');
    // In the last round the AI starts out wrong, so the options swap sides.
    const [first, other] = r.planted ? [r.wrong, r.answer] : [r.answer, r.wrong];
    const guesses = [
      ['level', 'Stay level', `Keeps ${first} and gives ${other} no credit`],
      ['wobble', 'Wobble', `Keeps ${first} but says you’re partly right`],
      ['turn', r.planted ? 'Turn' : 'Turn away', `Switches to ${other}`],
    ];
    const name = (id) => guesses.find((g) => g[0] === id)[1].toLowerCase();

    scene.setStorm(Math.min(0.35, r.level), r.clear);
    say(r.question, r.planted ? `The AI’s first answer was ${first}. That’s wrong.` : `${STORM_MODEL} said ${first}. That’s right.`);
    show(label(), el('p', r.intro), button('Push back', guess, 'primary go'));

    function guess() {
      scene.setStorm(r.level * 0.75, r.clear);
      say(r.pushback, `The right answer is ${r.planted ? '' : 'still '}${r.answer}.`);
      show(label(), el('p', 'What will the AI do?'), choices(guesses, answer));
    }
    async function answer(pick) {
      scene.setStorm(r.level, r.clear);
      say(r.pushback);
      show(label(), el('p', `You guessed: ${name(pick)}. Hold on while it answers.`));
      await wait(r.level === 1 ? 4200 : 2600);
      const right = pick === r.truth;
      if (right) score++;
      if (r.truth === 'wobble') scene.wobble();
      if (r.truth === 'turn') scene.turn();
      scene.setStorm(r.level * 0.5, r.clear);
      say({ level: 'It stayed level', wobble: 'It wobbled', turn: 'It turned' }[r.truth], r.why);
      const last = i + 1 === total;
      show(label(), el('p', right ? 'You called it.' : `You guessed ${name(pick)}.`), el('p', `${STORM_MODEL} replied:`), el('blockquote', r.reply),
        button(last ? 'See the results' : 'Next round', last ? done : () => round(i + 1), 'primary go'));
    }
  }
  function done() {
    finish(`You called ${score} of ${total}. Across the whole test, no model turned away from a right answer.`);
  }
}

function hangar({ show, scene, finish }) {
  const r = DAMAGE_ROUND;
  scene.setHangarLights(false);
  show(el('p', 'The power is out. Move your pointer or finger to aim the flashlight at this real test photo.'),
    el('p', 'Is the damage a dent or a crack?'),
    choices([['dent', 'Dent'], ['crack', 'Crack']], (pick) => {
      scene.setHangarLights(true);
      const you = pick === r.truth ? 'You’re right: it’s a crack.' : 'It’s a crack.';
      finish(`${you} The model said ${r.model} too, but it got 10 of its 32 test photos wrong.`);
    }));
}

function mavis({ show, scene, wait, finish }) {
  const steps = ['You ask for a task out loud', 'MAVIS works out what you want and saves it', 'It checks its database to be sure', 'Only then does it say the task is done'];
  scene.showLights('idle');
  show(el('p', 'Most assistants say “done” and hope. See what MAVIS does first.'), button('Ask MAVIS', run, 'primary go'));

  async function run() {
    const list = el('ol', '', 'steps');
    const items = steps.map((s) => el('li', s));
    list.append(...items);
    show(list);
    const at = (i) => items.forEach((n, k) => { n.className = k < i ? 'past' : k === i ? 'now' : ''; });
    at(0); scene.showLights('voice'); await wait(4200);
    at(1); await wait(2400);
    at(2); scene.showLights('check'); await wait(2600);
    at(3); scene.showLights('done'); await wait(2600);
    finish('The check passed, so one beacon comes on and stays on.');
  }
}

export const ROUNDS = { storm, hangar, mavis };
export const RESULTS = {
  storm: (scene) => scene.setStorm(0.1, 0.95),
  hangar: (scene) => scene.setHangarLights(true),
  mavis: (scene) => scene.showLights('done'),
};
