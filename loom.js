/* loom.js: text -> threading -> cloth -> pixels, and all the way back.
 *
 * Overshot threading has one rule: neighbouring threads sit on shafts of
 * opposite parity. So from any shaft there are exactly two places to go next,
 * one step up or one step down (1-2-3-4-1...). One thread, one bit.
 * Five threads, one letter.
 *
 * Works as a plain <script> (window.Loom) and as a CommonJS module.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Loom = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BITS = 5;
  // Every message opens with two steps up. The first fixes which way is "up"
  // for the reader; the second keeps floats short at the mirror line.
  const HEADER = [1, 1];
  const MAX_CHARS = 80;
  // A wrong reading agrees with each redundant crossing only by luck, one time
  // in two. Ask for twenty agreements before believing anything.
  const ENOUGH = 20;

  // ---- The alphabet -------------------------------------------------------

  // Zigzagging (up, down, up, down) keeps the weft on the same pair of shafts,
  // which leaves a long loose float. Commoner letters get the calmer words.
  const BY_FREQUENCY = " etaoinshrdlucmfwypvbgk.,'jxqz";

  function zigzag(bits) {
    let best = 1, run = 1;
    for (let i = 1; i < bits.length; i++) {
      run = bits[i] !== bits[i - 1] ? run + 1 : 1;
      if (run > best) best = run;
    }
    return best;
  }

  const WORDS = [];
  for (let n = 0; n < 1 << BITS; n++) {
    const w = [];
    for (let b = BITS - 1; b >= 0; b--) w.push((n >> b) & 1);
    // 01010 and 10101 are never used: 32 - 2 = 30 characters.
    if (zigzag(w) < BITS) WORDS.push(w);
  }
  WORDS.sort((a, b) => zigzag(a) - zigzag(b) || (a.join('') < b.join('') ? -1 : 1));

  const CODE = {}, LETTER = {};
  [...BY_FREQUENCY].forEach((ch, i) => {
    CODE[ch] = WORDS[i];
    LETTER[WORDS[i].join('')] = ch;
  });

  /** Reduce text to what the loom can weave. Reports what had to be left out. */
  function normalize(text) {
    const dropped = [];
    let out = '';
    const plain = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ');
    for (const ch of plain) {
      if (CODE[ch]) out += ch;
      else if (!dropped.includes(ch)) dropped.push(ch);
    }
    out = out.replace(/ +/g, ' ').trim();
    return { text: out.slice(0, MAX_CHARS).trim(), dropped, truncated: out.length > MAX_CHARS };
  }

  // ---- Threading ----------------------------------------------------------

  const stepsFor = (k) => HEADER.length + BITS * k;

  /** Shaft (0-3) of each thread from the first to the mirror point. */
  function threading(text) {
    const walk = [0];
    const steps = [...HEADER];
    for (const ch of text) steps.push(...CODE[ch]);
    for (const up of steps) walk.push((walk[walk.length - 1] + (up ? 1 : 3)) % 4);
    return walk;
  }

  /** Index into the half-threading for thread i of an endlessly mirrored cloth. */
  function fold(i, N) {
    const m = i % (2 * N);
    return m <= N ? m : 2 * N - m;
  }

  // ---- Cloth --------------------------------------------------------------

  const WARP = 0, WEFT = 1, HOLE = 2;

  /**
   * Treadled as drawn in: pick r uses the shafts of threads r and r+1, and the
   * pattern weft floats over every thread on either of those shafts.
   */
  function weave(text, rows, cols) {
    const walk = threading(text), N = walk.length - 1;
    const period = 2 * N;
    rows = rows || period; cols = cols || period + 1;
    const cells = new Uint8Array(rows * cols);
    const shaft = new Uint8Array(cols);
    for (let c = 0; c < cols; c++) shaft[c] = walk[fold(c, N)];
    for (let r = 0; r < rows; r++) {
      const a = walk[fold(r, N)], b = walk[fold(r + 1, N)];
      for (let c = 0; c < cols; c++) {
        cells[r * cols + c] = shaft[c] === a || shaft[c] === b ? WEFT : WARP;
      }
    }
    return { rows, cols, cells, N, period, walk };
  }

  // ---- Reading ------------------------------------------------------------

  /**
   * Read cloth with no knowledge of the text, using only which thread is on top
   * where. Cells marked HOLE are treated as unknown.
   *
   * Give thread j a sign x[j] = +1 or -1 saying which of the two shafts of its
   * parity it is on. Pick r carries the signs of threads r and r+1, one of
   * each parity, so any cell says
   *     weft on top  <=>  x[j] === x[k],  k being r or r+1, whichever matches j.
   * Every surviving cell is therefore one "same" or "different" between two
   * threads. A union-find that tracks sign stitches them all together.
   */
  function read(cloth) {
    const most = Math.min(cloth.cols - 1, cloth.rows);
    for (let k = 1; k <= MAX_CHARS && stepsFor(k) <= most; k++) {
      const signs = solve(cloth, stepsFor(k));
      if (!signs) continue; // contradiction: the mirror is not here
      const found = spell(signs, k);
      if (found) return found;
    }
    return null;
  }

  function solve({ rows, cols, cells }, N) {
    const parent = new Int32Array(N + 1), sign = new Int8Array(N + 1).fill(1);
    for (let i = 0; i <= N; i++) parent[i] = i;
    const find = (i) => {
      let s = 1, r = i;
      while (parent[r] !== r) { s *= sign[r]; r = parent[r]; }
      while (parent[i] !== r && i !== r) { // compress
        const next = parent[i], si = sign[i];
        parent[i] = r; sign[i] = s; s *= si; i = next;
      }
      return r;
    };
    let agreed = 0;
    const at = new Int32Array(cols);
    for (let c = 0; c < cols; c++) at[c] = fold(c, N);
    for (let r = 0; r < rows; r++) {
      const p = fold(r, N), q = fold(r + 1, N);
      for (let c = 0; c < cols; c++) {
        const v = cells[r * cols + c];
        if (v === HOLE) continue;
        const j = at[c], k = (j - p) % 2 === 0 ? p : q;
        const rel = v === WEFT ? 1 : -1;
        const a = find(j), b = find(k);
        const sj = j === a ? 1 : sign[j], sk = k === b ? 1 : sign[k];
        if (a === b) { if (sj * sk !== rel) return null; if (j !== k) agreed++; }
        else { parent[a] = b; sign[a] = sj * sk * rel; }
      }
    }
    if (agreed < ENOUGH) return null;
    // Express each thread relative to thread 0 or 1; null if cut off from it.
    const roots = [find(0), find(1)];
    const base = [0, 1].map((i) => (i === roots[i] ? 1 : sign[i]));
    const x = [];
    for (let i = 0; i <= N; i++) {
      const root = find(i);
      x.push(root === roots[i % 2] ? (i === root ? 1 : sign[i]) * base[i % 2] : null);
    }
    return x;
  }

  function spell(x, k) {
    // Shaft: evens 0 / 2, odds 1 / 3, with threads 0 and 1 on shafts 0 and 1.
    const s = x.map((v, i) => (v === null ? null : (i % 2) + (v === 1 ? 0 : 2)));
    const step = (i) => (s[i] === null || s[i + 1] === null ? null : (s[i + 1] - s[i] + 4) % 4 === 1 ? 1 : 0);
    if (step(1) === 0) return null;
    let text = '', lost = 0;
    for (let n = 0; n < k; n++) {
      let bits = '';
      for (let b = 0; b < BITS; b++) {
        const v = step(HEADER.length + n * BITS + b);
        bits += v === null ? '?' : v;
      }
      if (bits.includes('?')) { text += '\u00b7'; lost++; continue; }
      if (!LETTER[bits]) return null;
      text += LETTER[bits];
    }
    return lost === k ? null : { text, lost, length: k };
  }

  // ---- Pixels -------------------------------------------------------------

  /** Paint cloth as RGBA, `size` pixels per thread. Holes are transparent. */
  function paint(cloth, size, weft, warp) {
    const { rows, cols, cells } = cloth;
    const width = cols * size, height = rows * size;
    const data = new Uint8ClampedArray(width * height * 4);
    const mid = (size - 1) / 2 || 1;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const v = cells[r * cols + c];
      if (v === HOLE) continue;
      const left = c > 0 && cells[r * cols + c - 1] === v;
      const right = c < cols - 1 && cells[r * cols + c + 1] === v;
      const over = (r + c) % 2 === 0;
      const rgb = v === WEFT ? weft : warp;
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        let f = 1;
        if (size > 1) {
          const dy = Math.abs(y - mid) / mid, dx = Math.abs(x - mid) / mid;
          if (v === WEFT) { // a plump yarn, dipping where it goes under
            f = 1.06 - 0.2 * dy * dy;
            if ((x === 0 && !left) || (x === size - 1 && !right)) f -= 0.1;
          } else f = over ? 1 - 0.09 * dx * dx : 0.95 - 0.09 * dy * dy;
        }
        const o = ((r * size + y) * width + c * size + x) * 4;
        data[o] = rgb[0] * f; data[o + 1] = rgb[1] * f; data[o + 2] = rgb[2] * f; data[o + 3] = 255;
      }
    }
    return { width, height, data };
  }

  /** Recover the grid from pixels alone: two yarns, some holes, unknown scale. */
  function scan({ width, height, data }) {
    const n = width * height;
    // Find the two yarn colours: start from the extremes, then average.
    let lo = null, hi = null;
    for (let i = 0; i < n; i++) {
      if (data[i * 4 + 3] < 128) continue;
      const l = data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2];
      if (!lo || l < lo.l) lo = { l, i };
      if (!hi || l > hi.l) hi = { l, i };
    }
    if (!lo || hi.l - lo.l < 30) return null;
    let A = [...data.subarray(lo.i * 4, lo.i * 4 + 3)], B = [...data.subarray(hi.i * 4, hi.i * 4 + 3)];
    const kind = new Uint8Array(n);
    for (let pass = 0; pass < 6; pass++) {
      const sum = [[0, 0, 0, 0], [0, 0, 0, 0]];
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        if (data[o + 3] < 128) { kind[i] = HOLE; continue; }
        let da = 0, db = 0;
        for (let h = 0; h < 3; h++) { da += (data[o + h] - A[h]) ** 2; db += (data[o + h] - B[h]) ** 2; }
        const g = da <= db ? 0 : 1;
        kind[i] = g;
        for (let h = 0; h < 3; h++) sum[g][h] += data[o + h];
        sum[g][3]++;
      }
      if (!sum[0][3] || !sum[1][3]) return null;
      A = sum[0].slice(0, 3).map((v) => v / sum[0][3]);
      B = sum[1].slice(0, 3).map((v) => v / sum[1][3]);
    }
    // Thread size: every colour change falls on a multiple of it.
    let size = gcd(width, height);
    for (let y = 0; y < height && size > 1; y++) for (let x = 1; x < width; x++) {
      if (kind[y * width + x] !== kind[y * width + x - 1]) size = gcd(size, x);
    }
    for (let y = 1; y < height && size > 1; y++) for (let x = 0; x < width; x++) {
      if (kind[y * width + x] !== kind[(y - 1) * width + x]) size = gcd(size, y);
    }
    const cols = width / size, rows = height / size;
    const cells = new Uint8Array(rows * cols);
    let diagonal = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const v = kind[r * size * width + c * size];
      cells[r * cols + c] = v;
      if (r === c && v !== HOLE) diagonal += v ? 1 : -1;
    }
    // Pattern weft always covers the diagonal, which tells us which yarn it is.
    if (diagonal < 0) for (let i = 0; i < cells.length; i++) if (cells[i] !== HOLE) cells[i] ^= 1;
    return { rows, cols, cells, size };
  }

  function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a; }

  // ---- For real looms -----------------------------------------------------

  /** One full repeat as a WIF 1.1 file, with tabby between the pattern picks. */
  function wif(text, weft, warp) {
    const { walk, N, period } = weave(text, 1, 1);
    const ends = period + 1, picks = period * 2;
    const L = [];
    const section = (name, lines) => L.push(`[${name}]`, ...lines, '');
    section('WIF', ['Version=1.1', 'Date=April 20, 1997', 'Developers=wif@mhsoft.com', 'Source Program=Name Draft', 'Source Version=1.0']);
    section('CONTENTS', ['COLOR PALETTE', 'TEXT', 'WEAVING', 'WARP', 'WEFT', 'COLOR TABLE', 'THREADING', 'TIEUP', 'TREADLING', 'WEFT COLORS'].map((s) => s + '=true'));
    section('COLOR PALETTE', ['Range=0,255', 'Entries=2']);
    section('TEXT', [`Title=${text}`]);
    section('WEAVING', ['Rising Shed=true', 'Shafts=4', 'Treadles=6']);
    section('WARP', [`Threads=${ends}`, 'Color=1']);
    section('WEFT', [`Threads=${picks}`, 'Color=1']);
    section('COLOR TABLE', [`1=${warp.join(',')}`, `2=${weft.join(',')}`]);
    section('THREADING', Array.from({ length: ends }, (_, i) => `${i + 1}=${walk[fold(i, N)] + 1}`));
    // Treadle b lifts the shafts the pattern weft passes under. 5 and 6 are tabby.
    section('TIEUP', ['1=3,4', '2=1,4', '3=1,2', '4=2,3', '5=1,3', '6=2,4']);
    const treadling = [], colors = [];
    for (let r = 0; r < period; r++) {
      const a = walk[fold(r, N)], b = walk[fold(r + 1, N)];
      const block = (a + 1) % 4 === b ? a : b;
      treadling.push(`${2 * r + 1}=${block + 1}`, `${2 * r + 2}=${r % 2 ? 6 : 5}`);
      colors.push(`${2 * r + 1}=2`, `${2 * r + 2}=1`);
    }
    section('TREADLING', treadling);
    section('WEFT COLORS', colors);
    return L.join('\r\n');
  }

  return { BITS, HEADER, MAX_CHARS, ALPHABET: BY_FREQUENCY, CODE, WARP, WEFT, HOLE,
    normalize, threading, fold, weave, read, paint, scan, wif };
});
