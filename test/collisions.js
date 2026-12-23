// Which messages weave the same cloth as a shorter one? (Run: node test/collisions.js)
// The mirrored walk of a short text can be re-read as the start of a longer one
// whenever the longer half-length is an odd multiple of the shorter.
const L = require('../loom.js');
const letterOf = Object.fromEntries(Object.entries(L.CODE).map(([c, w]) => [w.join(''), c]));
const same = (a, b) => {
  const A = L.weave(a, 40, 700), B = L.weave(b, 40, 700);
  return A.cells.every((v, i) => v === B.cells[i]);
};
let found = 0, tried = 0;
const chars = [...L.ALPHABET];
for (const text of [...chars, ...chars.flatMap((a) => chars.map((b) => a + b))]) {
  tried++;
  const w = L.threading(text), N = w.length - 1;
  for (let m = 3; m <= 41; m += 2) {
    const steps = N * m - L.HEADER.length;
    if (steps % L.BITS || steps / L.BITS > L.MAX_CHARS) continue;
    let out = '';
    for (let i = L.HEADER.length; i < N * m; i += L.BITS) {
      let bits = '';
      for (let b = 0; b < L.BITS; b++) bits += (w[L.fold(i + b + 1, N)] - w[L.fold(i + b, N)] + 4) % 4 === 1 ? 1 : 0;
      if (!letterOf[bits]) { out = null; break; }
      out += letterOf[bits];
    }
    if (out) { found++; console.log(JSON.stringify(text), '=', JSON.stringify(out), same(text, out)); }
  }
}
console.log(`${tried} short texts tried, ${found} collisions`);
