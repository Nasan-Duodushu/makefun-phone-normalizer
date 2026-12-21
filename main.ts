// Digits, Settled in One Pass — entry point.
// The program itself lives in solve.mjs: Node strips types from
// main.ts at every start, and that cost grows with file size, so
// keeping this file to one import is measurably faster in a timed
// bounty. See solve.mjs for the normalizer.
import "./solve.mjs";
