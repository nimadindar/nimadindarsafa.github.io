import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const script = await readFile(new URL('../scripts/about-stream.js', import.meta.url), 'utf8');

class Element {
  constructor(text = '') {
    this.children = [];
    this.text = text;
    this.className = '';
    this.attributes = {};
    this.dataset = {};
    this.classList = {
      add: name => { this.className += ` ${name}`; },
      remove: name => { this.className = this.className.split(' ').filter(item => item !== name).join(' '); },
    };
  }
  get textContent() { return this.text + this.children.map(child => child.textContent).join(''); }
  set textContent(value) { this.text = value; this.children = []; }
  get childNodes() { return this.children; }
  append(child) { this.children.push(child); }
  replaceChildren(...children) { this.text = ''; this.children = children; }
  setAttribute(key, value) { this.attributes[key] = value; }
}

function events(target = {}) {
  const listeners = new Map();
  return Object.assign(target, {
    addEventListener(name, fn) { listeners.set(name, fn); },
    removeEventListener(name) { listeners.delete(name); },
    emit(name, event) { listeners.get(name)?.(event); },
  });
}

function setup({ reduced = false, hidden = false, missing = false } = {}) {
  const paragraphs = ['Hi there! I am Nima.', 'I study neural networks.'].map(text => {
    const paragraph = new Element();
    paragraph.append(new Element(text));
    return paragraph;
  });
  const originals = paragraphs.map(paragraph => paragraph.childNodes[0]);
  const about = new Element();
  about.querySelectorAll = () => paragraphs;
  const motion = events({ matches: reduced });
  const document = events({
    hidden,
    querySelector: () => missing ? null : about,
    createElement: () => new Element(),
  });
  const window = events({ matchMedia: () => motion });
  let pending;
  let nextId = 0;
  runInNewContext(script, {
    document, window,
    requestAnimationFrame(callback) { pending = callback; return ++nextId; },
    cancelAnimationFrame() { pending = null; },
  });
  return {
    about, paragraphs, originals, motion, window, document,
    step(time) { const callback = pending; pending = null; callback?.(time); },
    get pending() { return pending; },
    get tokens() { return paragraphs.flatMap(paragraph => paragraph.children[1]?.children ?? []); },
  };
}

test('reveals only biography tokens in sequence and restores exact original nodes', () => {
  const page = setup();
  assert.equal(page.about.dataset.streaming, 'true');
  assert.equal(page.tokens.filter(token => token.className.includes('is-visible')).length, 0);
  // Full accessible text is present immediately; the animated copy is excluded.
  assert.equal(page.paragraphs[0].children[0].textContent, 'Hi there! I am Nima.');
  assert.equal(page.paragraphs[0].children[1].attributes['aria-hidden'], 'true');
  assert.equal(page.tokens.map(token => token.textContent).join(''), 'Hi there! I am Nima.I study neural networks.');
  page.step(100);
  assert.equal(page.tokens.filter(token => token.className.includes('is-visible')).length, 1);
  page.step(144);
  assert.equal(page.tokens.filter(token => token.className.includes('is-visible')).length, 2);
  page.step(156);
  assert.equal(page.tokens.filter(token => token.className.includes('is-visible')).length, 3);
  page.step(6200);
  assert.equal(page.about.dataset.streaming, undefined);
  page.paragraphs.forEach((paragraph, index) => assert.equal(paragraph.children[0], page.originals[index]));
  assert.equal(page.pending, null);
});

test('reduced motion and background loads keep the complete biography visible', () => {
  for (const options of [{ reduced: true }, { hidden: true }]) {
    const page = setup(options);
    assert.equal(page.about.dataset.streaming, undefined);
    assert.ok(!page.pending);
    page.paragraphs.forEach((paragraph, index) => assert.equal(paragraph.children[0], page.originals[index]));
  }
  assert.doesNotThrow(() => setup({ missing: true }));
});

test('printing, leaving the page, hiding the tab, and enabling reduced motion finish immediately', () => {
  for (const event of ['beforeprint', 'pagehide', 'visibilitychange', 'motion']) {
    const page = setup();
    page.step(100);
    if (event === 'motion') page.motion.emit('change', { matches: true });
    else if (event === 'visibilitychange') {
      page.document.hidden = true;
      page.document.emit(event);
    } else page.window.emit(event);
    assert.equal(page.about.dataset.streaming, undefined, event);
    assert.equal(page.pending, null, event);
    page.paragraphs.forEach((paragraph, index) => assert.equal(paragraph.children[0], page.originals[index]));
  }
});
