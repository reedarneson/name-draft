const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../loom.js');

const INDIGO = [38, 58, 104], LINEN = [226, 221, 207];
let seed = 20261223;
const rnd = () => { // mulberry32, so failures repeat
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const randomText = (max) => {
  for (;;) {
    let s = '';
    const n = 1 + Math.floor(rnd() * max);
    for (let i = 0; i < n; i++) s += L.ALPHABET[Math.floor(rnd() * 30)];
    s = L.normalize(s).text;
    if (s) return s;
  }
};
const LINE = 'the light is coming back';

test('thirty characters, each with its own word', () => {
  assert.equal(Object.keys(L.CODE).length, 30);
  assert.equal(new Set(Object.values(L.CODE).map(String)).size, 30);
});

test('normalize keeps what it can and says what it dropped', () => {
  assert.deepEqual(L.normalize('  Caf\u00e9  No. 9! '), { text: 'cafe no.', dropped: ['9', '!'], truncated: false });
  assert.equal(L.normalize('a'.repeat(200)).text.length, L.MAX_CHARS);
});

test('neighbouring threads always alternate odd and even shafts, across repeats too', () => {
  for (let n = 0; n < 200; n++) {
    const w = L.threading(randomText(20)), N = w.length - 1;
    for (let i = 0; i < 4 * N; i++) assert.equal((w[L.fold(i, N)] + w[L.fold(i + 1, N)]) % 2, 1);
  }
});

test('no weft float is longer than nine threads', () => {
  let longest = 0;
  const chars = [...L.ALPHABET];
  const check = (text) => {
    const w = L.threading(text), N = w.length - 1;
    for (let i = 0; i < 2 * N; i++) {
      const a = w[L.fold(i, N)], b = w[L.fold(i + 1, N)];
      let j = i + 2;
      while (w[L.fold(j, N)] === a || w[L.fold(j, N)] === b) j++;
      longest = Math.max(longest, j - i);
    }
  };
  // Floats only span two letters, so every pair in every position is everything.
  for (const a of chars) { check(a); for (const b of chars) check(a + b); }
  assert.equal(longest, 9);
});

test('cloth reads back, for 1000 random texts at odd sizes', () => {
  for (let n = 0; n < 1000; n++) {
    const text = randomText(L.MAX_CHARS);
    const N = L.threading(text).length - 1;
    const cloth = L.weave(text, 2 * N + Math.floor(rnd() * 50), 2 * N + 1 + Math.floor(rnd() * 90));
    assert.deepEqual(L.read(cloth), { text, lost: 0, length: text.length });
  }
});

test('pixels read back, for any thread size and either yarn darker', () => {
  for (let size = 1; size <= 9; size++) for (const [a, b] of [[INDIGO, LINEN], [LINEN, INDIGO]]) {
    const text = randomText(12);
    const grid = L.scan(L.paint(L.weave(text), size, a, b));
    assert.equal(grid.size, size);
    assert.equal(L.read(grid).text, text);
  }
});

test('one repeat still reads with 95% of the cloth gone at random', () => {
  for (let n = 0; n < 50; n++) {
    const cloth = L.weave(LINE);
    for (let i = 0; i < cloth.cells.length; i++) if (rnd() < 0.95) cloth.cells[i] = L.HOLE;
    assert.equal(L.read(L.scan(L.paint(cloth, 3, INDIGO, LINEN))).text, LINE);
  }
});

test('damage loses letters, it does not invent them', () => {
  // Hide every cell that mentions threads 30-31: two letters at most can go.
  const cloth = L.weave(LINE);
  for (let r = 0; r < cloth.rows; r++) for (let c = 0; c < cloth.cols; c++) {
    const near = [c, r, r + 1].map((i) => L.fold(i, cloth.N));
    if (near.some((i) => i === 30 || i === 31)) cloth.cells[r * cloth.cols + c] = L.HOLE;
  }
  const { text, lost } = L.read(cloth);
  assert.ok(lost >= 1 && lost <= 2);
  [...text].forEach((ch, i) => assert.ok(ch === '\u00b7' || ch === LINE[i]));
});

test('from almost nothing, it stays silent rather than guess', () => {
  for (const gone of [0.99, 0.995, 0.998, 0.999, 0.9995]) for (let n = 0; n < 200; n++) {
    const cloth = L.weave(LINE);
    for (let i = 0; i < cloth.cells.length; i++) if (rnd() < gone) cloth.cells[i] = L.HOLE;
    const found = L.read(cloth);
    if (!found) continue;
    assert.equal(found.length, LINE.length);
    [...found.text].forEach((ch, i) => assert.ok(ch === '\u00b7' || ch === LINE[i]));
  }
});

test('blank and unrelated images read as nothing', () => {
  const w = 60, h = 60;
  assert.equal(L.scan({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(255) }), null);
  const noise = { rows: h, cols: w, cells: Uint8Array.from({ length: w * h }, () => (rnd() < 0.5 ? 1 : 0)) };
  assert.equal(L.read(noise), null);
});

test('the WIF file, woven by its own tie-up, gives the same cloth', () => {
  const sections = {};
  let current;
  for (const line of L.wif(LINE, INDIGO, LINEN).split('\r\n')) {
    if (line.startsWith('[')) current = sections[line.slice(1, -1)] = {};
    else if (line) { const i = line.indexOf('='); current[line.slice(0, i)] = line.slice(i + 1); }
  }
  const cloth = L.weave(LINE);
  assert.equal(+sections.WARP.Threads, cloth.cols);
  assert.equal(+sections.WEFT.Threads, cloth.rows * 2);
  for (let r = 0; r < cloth.rows; r++) {
    const lifted = sections.TIEUP[sections.TREADLING[2 * r + 1]].split(',');
    for (let c = 0; c < cloth.cols; c++) {
      const warpUp = lifted.includes(sections.THREADING[c + 1]);
      assert.equal(cloth.cells[r * cloth.cols + c], warpUp ? L.WARP : L.WEFT);
    }
  }
});
