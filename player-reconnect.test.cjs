const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Execute the actual player block; the menu, metadata polling and scene navigation are separate.
const source = fs.readFileSync(`${__dirname}/app.js`, 'utf8');
const from = source.indexOf('  const player = document.getElementById("demoPlayer")');
const to = source.indexOf('    /* Metadati in onda:');
assert.ok(from >= 0 && to > from, 'Production player block must be available');
const playerCode = source.slice(from, to) + '\n}';

function harness() {
  let now = 10000;
  let nextTimer = 1;
  const timers = new Map();
  const audios = [];
  class Element {
    constructor() {
      this.events = {};
      this.attrs = {};
      this.children = [];
      this.value = '70';
      this.classList = { toggle() {} };
    }
    set textContent(value) { this.children = []; this.text = value; }
    get textContent() { return (this.text || '') + this.children.map(x => x.textContent).join(''); }
    append(...nodes) { this.children.push(...nodes); }
    setAttribute(name, value) { this.attrs[name] = value; }
    getAttribute(name) { return this.attrs[name]; }
    addEventListener(name, fn) { (this.events[name] ||= []).push(fn); }
    fire(name) { for (const fn of [...(this.events[name] || [])]) fn({}); }
  }
  class Audio extends Element {
    constructor() {
      super();
      this.src = '';
      this.currentSrc = '';
      this.currentTime = 0;
      this.readyState = 0;
      this.error = null;
      this.paused = true;
      this.playCalls = 0;
      this.promises = [];
      audios.push(this);
    }
    load() { this.currentTime = 0; this.readyState = 0; this.error = null; this.currentSrc = this.src; this.paused = true; }
    play() {
      this.paused = false;
      this.playCalls++;
      return new Promise((resolve, reject) => this.promises.push({ resolve, reject }));
    }
    pause() { const changed = !this.paused; this.paused = true; if (changed) this.fire('pause'); }
    removeAttribute(name) { if (name === 'src') this.src = ''; }
    playing() { this.paused = false; this.readyState = 3; this.fire('playing'); }
  }
  const ids = Object.fromEntries(['demoPlayer', 'demoToggle', 'playerStatus', 'demoToggleText',
    'miniPlayer', 'miniToggle', 'miniToggleText', 'demoVolume'].map(id => [id, new Element()]));
  const document = {
    getElementById: id => ids[id] || null,
    body: new Element(),
    createElement: () => new Element(),
    createTextNode: textContent => ({ textContent })
  };
  const window = {
    location: { protocol: 'https:' },
    setTimeout: (fn, delay) => { const id = nextTimer++; timers.set(id, { fn, at: now + delay }); return id; },
    clearTimeout: id => timers.delete(id)
  };
  vm.runInNewContext(playerCode, { document, window, Audio, URL, Date: { now: () => now } });
  const advance = ms => {
    const target = now + ms;
    while (true) {
      const entry = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (!entry || entry[1].at > target) break;
      now = entry[1].at;
      timers.delete(entry[0]);
      entry[1].fn();
    }
    now = target;
  };
  return { ids, audios, timers, advance, start: () => ids.demoToggle.fire('click'),
    status: () => ids.playerStatus.textContent };
}

test('no audio connection or autoplay until a user clicks', () => {
  const h = harness();
  h.advance(60000);
  assert.equal(h.audios.length, 0);
  h.start();
  assert.equal(h.audios.length, 1);
  assert.equal(h.audios[0].playCalls, 1);
  assert.equal(new URL(h.audios[0].src).protocol, 'https:');
});

test('repeated buffering events cannot postpone the 15 second recovery', () => {
  const h = harness(); h.start();
  const a = h.audios[0]; const first = a.src;
  for (let i = 0; i < 2; i++) { h.advance(5000); a.fire('waiting'); }
  h.advance(5000);
  assert.equal(a.playCalls, 2);
  assert.notEqual(a.src, first);
  assert.match(h.status(), /Riconnessione/);
});

test('an outage ends after two automatic retries and releases the connection', () => {
  const h = harness(); h.start(); const a = h.audios[0];
  h.advance(45000);
  assert.equal(a.playCalls, 3);
  assert.equal(a.src, '');
  assert.equal(h.timers.size, 0);
  assert.equal(h.ids.demoToggle.getAttribute('aria-pressed'), 'false');
  assert.match(h.status(), /Premi Avvia/);
  assert.match(h.status(), /player pubblico/);
  h.advance(90000);
  assert.equal(a.playCalls, 3);
});

test('stalled notifications do not reconnect a stream whose playback advances', () => {
  const h = harness(); h.start(); const a = h.audios[0]; a.playing();
  for (let i = 0; i < 5; i++) {
    a.fire('stalled'); a.currentTime += 15; h.advance(15000);
  }
  assert.equal(a.playCalls, 1);
  assert.match(h.status(), /In ascolto/);
});

test('pause cancels recovery, closes the stream and ignores late playing events', () => {
  const h = harness(); h.start(); const a = h.audios[0];
  h.ids.miniToggle.fire('click');
  a.playing(); h.advance(60000);
  assert.equal(a.playCalls, 1);
  assert.equal(a.src, '');
  assert.equal(h.timers.size, 0);
  assert.equal(h.ids.demoToggle.getAttribute('aria-pressed'), 'false');
  assert.equal(h.ids.miniToggle.getAttribute('aria-pressed'), 'false');
  assert.match(h.status(), /in pausa/);
});

test('a rejected old play promise cannot stop a later manual start', async () => {
  const h = harness(); h.start(); const a = h.audios[0];
  const old = a.promises[0]; h.start(); h.start(); a.playing();
  old.reject(new Error('old network request'));
  await Promise.resolve(); await Promise.resolve();
  assert.equal(a.playCalls, 2);
  assert.equal(h.ids.demoToggle.getAttribute('aria-pressed'), 'true');
  assert.match(h.status(), /In ascolto/);
});

test('browser autoplay denial requests a manual click and never loops', async () => {
  const h = harness(); h.start(); const a = h.audios[0];
  a.promises[0].reject(Object.assign(new Error('gesture required'), { name: 'NotAllowedError' }));
  await Promise.resolve(); await Promise.resolve(); h.advance(60000);
  assert.equal(a.playCalls, 1);
  assert.equal(a.src, '');
  assert.match(h.status(), /Premi Avvia/);
});

test('fresh connections retain volume and synchronize main and compact controls', () => {
  const h = harness(); h.ids.demoVolume.value = '33'; h.start();
  const a = h.audios[0]; const first = a.src; a.playing();
  assert.equal(a.volume, 0.33);
  h.ids.demoVolume.value = '42'; h.ids.demoVolume.fire('input');
  h.advance(15000);
  assert.equal(a.volume, 0.42);
  assert.notEqual(a.src, first);
  a.playing();
  assert.equal(h.audios.length, 1);
  assert.equal(h.ids.demoToggle.getAttribute('aria-pressed'), 'true');
  assert.equal(h.ids.miniToggle.getAttribute('aria-pressed'), 'true');
});

test('brief playing events cannot reset the retry budget', () => {
  const h = harness(); h.start(); const a = h.audios[0];
  h.advance(15000); a.playing();
  h.advance(15000); a.playing();
  h.advance(15000);
  assert.equal(a.playCalls, 3);
  assert.match(h.status(), /Premi Avvia/);
});

test('30 seconds of stable progressing playback restores the retry budget', () => {
  const h = harness(); h.start(); const a = h.audios[0];
  h.advance(15000); a.playing();
  a.currentTime = 15; h.advance(15000);
  a.currentTime = 30; h.advance(15000);
  a.fire('waiting'); h.advance(15000); h.advance(15000);
  assert.equal(a.playCalls, 4);
  assert.notEqual(a.src, '');
});
