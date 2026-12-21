// Fastest Phone Normalizer: one pass over the input bytes, answers
// written straight into a preallocated output buffer. No line is ever
// materialised as a string; digits of the current line collect in a
// fixed scratch array while a small state machine validates the
// extension tail (x / ext / ext. / extension / #) in the same pass.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

// Calling-code table from the brief, packed per code:
//   value = (trunkZero ? 4096 : 0) | sum(1 << nationalLength)
// Indexed by the numeric code itself (1, 20..99, 212..972), so a
// lookup is one array read. No code prefixes another, therefore
// trying 3 digits, then 2, then 1 can match at most one row.
const TABLE = new Int16Array(1000);
const ROWS = [
  [1, 0, [10]], [20, 1, [8, 9, 10]], [27, 1, [9]], [30, 0, [10]],
  [31, 1, [9]], [32, 1, [8, 9]], [33, 1, [9]], [34, 0, [9]],
  [39, 0, [6, 7, 8, 9, 10, 11]], [40, 1, [9]], [41, 1, [9]],
  [44, 1, [9, 10]], [45, 0, [8]], [46, 1, [7, 8, 9]], [47, 0, [8]],
  [48, 0, [9]], [49, 1, [6, 7, 8, 9, 10, 11]], [51, 1, [8, 9]],
  [52, 0, [10]], [55, 1, [10, 11]], [56, 0, [9]], [60, 1, [8, 9, 10]],
  [61, 1, [9]], [64, 1, [8, 9, 10]], [65, 0, [8]], [66, 1, [8, 9]],
  [81, 1, [9, 10]], [82, 1, [8, 9, 10]], [84, 1, [9, 10]],
  [86, 1, [10, 11]], [90, 1, [10]], [91, 1, [10]], [92, 1, [9, 10]],
  [94, 1, [9]], [212, 1, [9]], [234, 1, [8, 10]], [254, 1, [9]],
  [351, 0, [9]], [353, 1, [7, 8, 9]], [380, 1, [9]], [420, 0, [9]],
  [852, 0, [8]], [886, 1, [8, 9]], [966, 1, [9]], [971, 1, [8, 9]],
  [972, 1, [8, 9]],
];
for (const [code, trunk, lengths] of ROWS) {
  let mask = trunk ? 4096 : 0;
  for (const len of lengths) mask |= 1 << len;
  TABLE[code] = mask;
}

const name = readdirSync("/input")[0];
const buf = readFileSync("/input/" + name);
// Worst case every input byte is an empty line: 1 byte in, 8 out.
const out = Buffer.allocUnsafe(buf.length * 8 + 64);
const digits = new Uint8Array(64);
let pos = 0;

// Per-line state, reset at every LF (and once at EOF for a final
// line without one; a trailing LF does not start an extra line).
let nd = 0;      // digits collected
let plus = 0;    // a '+' was seen before any digit
let bad = 0;     // line already settled INVALID
let tail = 0;    // extension state machine, 0 = still in the number
let extDigits = 0;

function finishLine() {
  // A good tail ends in state 11 (extension digits) or 12 (blanks
  // after them); state 0 means there was no tail at all.
  if (bad || nd === 0 || (tail !== 0 && tail !== 11 && tail !== 12)) {
    out[pos++] = 73; out[pos++] = 78; out[pos++] = 86; out[pos++] = 65;
    out[pos++] = 76; out[pos++] = 73; out[pos++] = 68; out[pos++] = 10;
    return;
  }
  let s = 0; // first digit of calling code + national part
  if (!plus) {
    if (digits[0] === 0) {
      if (nd >= 2 && digits[1] === 0) s = 2;
      else if (nd >= 3 && digits[1] === 1 && digits[2] === 1) s = 3;
      else { bad = 1; finishLine(); return; }
    } else if (nd === 10 && digits[0] >= 2) {
      // Ten bare digits are a North American national number.
      out[pos++] = 43; out[pos++] = 49;
      for (let i = 0; i < 10; i++) out[pos++] = digits[i] + 48;
      out[pos++] = 10;
      return;
    }
  }
  const rest = nd - s;
  let code = 0, codeLen = 0, info = 0;
  // No calling code begins with 0; without this guard the numeric
  // lookup below would read 044 as code 44 (the "000 44 ..." case).
  if (digits[s] !== 0) {
  if (rest >= 3) {
    const c3 = digits[s] * 100 + digits[s + 1] * 10 + digits[s + 2];
    if (TABLE[c3]) { code = c3; codeLen = 3; info = TABLE[c3]; }
  }
  if (!codeLen && rest >= 2) {
    const c2 = digits[s] * 10 + digits[s + 1];
    if (TABLE[c2]) { code = c2; codeLen = 2; info = TABLE[c2]; }
  }
  if (!codeLen && rest >= 1 && TABLE[digits[s]]) {
    code = digits[s]; codeLen = 1; info = TABLE[code];
  }
  }
  let n = s + codeLen; // first national digit
  if (info & 4096 && n < nd && digits[n] === 0) n++; // drop one trunk 0
  const natLen = nd - n;
  const firstOk = code === 1 ? digits[n] >= 2
    : code === 39 || digits[n] !== 0; // Italy keeps its leading 0
  // natLen capped at 11 before the shift: 1 << 38 would wrap to 1 << 6.
  if (!codeLen || natLen < 1 || natLen > 11 || !(info & (1 << natLen)) || !firstOk) {
    out[pos++] = 73; out[pos++] = 78; out[pos++] = 86; out[pos++] = 65;
    out[pos++] = 76; out[pos++] = 73; out[pos++] = 68; out[pos++] = 10;
    return;
  }
  out[pos++] = 43; // '+'
  for (let i = s; i < s + codeLen; i++) out[pos++] = digits[i] + 48;
  for (let i = n; i < nd; i++) out[pos++] = digits[i] + 48;
  out[pos++] = 10;
}

for (let i = 0; i < buf.length; i++) {
  const c = buf[i];
  if (c === 10) { // LF: settle the line, reset state
    finishLine();
    nd = 0; plus = 0; bad = 0; tail = 0; extDigits = 0;
    continue;
  }
  if (c === 13 || bad) continue; // CR of a CRLF ending; settled lines skip
  if (tail === 0) {
    if (c >= 48 && c <= 57) { if (nd < 64) digits[nd++] = c - 48; else bad = 1; }
    else if (c === 43) { if (plus || nd > 0) bad = 1; else plus = 1; }
    else if (c === 32 || c === 9 || c === 45 || c === 46 ||
             c === 47 || c === 40 || c === 41) { /* noise */ }
    else if (c === 35 || c === 120 || c === 88) tail = 10; // # or x marker
    else if (c === 101 || c === 69) tail = 1;              // e...
    else bad = 1;
    continue;
  }
  // Inside the extension tail. Letters compare case-insensitively.
  const lc = c | 32;
  switch (tail) {
    case 1: tail = lc === 120 ? 2 : -1; break;            // ex
    case 2: tail = lc === 116 ? 3 : -1; break;            // ext
    case 3: // ext, then '.', 'e' (extension), a blank or a digit
      if (c === 46) tail = 4;
      else if (lc === 101) tail = 5;
      else if (c === 32 || c === 9) tail = 10;
      else if (c >= 48 && c <= 57) { tail = 11; extDigits = 1; }
      else tail = -1;
      break;
    case 4: // ext.
      if (c === 32 || c === 9) tail = 10;
      else if (c >= 48 && c <= 57) { tail = 11; extDigits = 1; }
      else tail = -1;
      break;
    case 5: tail = lc === 110 ? 6 : -1; break;            // exten
    case 6: tail = lc === 115 ? 7 : -1; break;            // extens
    case 7: tail = lc === 105 ? 8 : -1; break;            // extensi
    case 8: tail = lc === 111 ? 9 : -1; break;            // extensio
    case 9: tail = lc === 110 ? 10 : -1; break;           // extension
    case 10: // marker done, blanks, then 1-6 digits
      if (c >= 48 && c <= 57) { tail = 11; extDigits = 1; }
      else if (c !== 32 && c !== 9) tail = -1;
      break;
    case 11: // extension digits
      if (c >= 48 && c <= 57) { if (++extDigits > 6) tail = -1; }
      else if (c === 32 || c === 9) tail = 12;
      else tail = -1;
      break;
    default: // 12: blanks after the extension digits
      if (c !== 32 && c !== 9) tail = -1;
  }
  if (tail === -1) bad = 1;
}
// A final line with no LF still counts; an input ending in LF (or an
// empty input) has no extra line. Any state touched means a line.
if (buf.length > 0 && buf[buf.length - 1] !== 10) finishLine();

const outName = name.endsWith(".in") ? name.slice(0, -3) + ".out" : name + ".out";
writeFileSync("/output/" + outName, out.subarray(0, pos));
