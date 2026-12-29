// Compares the beat detector with the cardiologists' annotations of the
// MIT-BIH Arrhythmia Database (https://physionet.org/content/mitdb/1.0.0/, ODC-By 1.0).
// The records are downloaded once to server/evaluation-data and are not committed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ALGORITHM_VERSION, BeatDetector } from "../services/ecgAnalysis.js";

const SOURCE = "https://physionet.org/files/mitdb/1.0.0/";
const FOLDER = fileURLToPath(new URL("../evaluation-data/", import.meta.url));
const ALL = [100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 111, 112, 113, 114, 115, 116, 117, 118, 119, 121, 122, 123, 124,
  200, 201, 202, 203, 205, 207, 208, 209, 210, 212, 213, 214, 215, 217, 219, 220, 221, 222, 223, 228, 230, 231, 232, 233, 234];
const TOLERANCE_MS = 150; // the usual window for this comparison
const BEAT_CODES = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 25, 30, 34, 35, 38, 41]);

async function file(name) {
  const path = FOLDER + name;
  if (!existsSync(path)) {
    const response = await fetch(SOURCE + name);
    if (!response.ok) throw new Error(`Could not download ${name} (${response.status})`);
    writeFileSync(path, Buffer.from(await response.arrayBuffer()));
  }
  return readFileSync(path);
}

/** First signal of a two-signal record in format 212: two 12-bit samples in 3 bytes. */
function firstSignal(data) {
  const samples = new Int16Array(Math.floor(data.length / 3));
  for (let i = 0; i < samples.length; i++) {
    const value = data[i * 3] | ((data[i * 3 + 1] & 0x0f) << 8);
    samples[i] = value > 2047 ? value - 4096 : value;
  }
  return samples;
}

/** Sample numbers of the annotated beats. */
function beats(data) {
  const found = [];
  let time = 0;
  for (let at = 0; at + 1 < data.length; ) {
    const word = data.readUInt16LE(at);
    at += 2;
    const code = word >> 10;
    const value = word & 0x3ff;
    if (word === 0) break;
    if (code === 59) { // a long interval, high half first
      time += (data.readInt16LE(at) << 16) + data.readUInt16LE(at + 2);
      at += 4;
    } else if (code === 63) { // text
      at += value + (value % 2);
    } else if (code < 60) {
      time += value;
      if (BEAT_CODES.has(code)) found.push(time);
    }
  }
  return found;
}

function match(found, expected) {
  let hits = 0;
  let next = 0;
  for (const t of expected) {
    while (next < found.length && found[next] < t - TOLERANCE_MS) next++;
    if (next < found.length && found[next] <= t + TOLERANCE_MS) {
      hits++;
      next++;
    }
  }
  return { hits, missed: expected.length - hits, extra: found.length - hits };
}

const meanRate = (times) => (60000 * (times.length - 1)) / (times.at(-1) - times[0]);

mkdirSync(FOLDER, { recursive: true });
const records = process.argv.length > 2 ? process.argv.slice(2) : ALL;
const total = { beats: 0, hits: 0, missed: 0, extra: 0 };
console.log(`Detector ${ALGORITHM_VERSION}, first signal of each record, ${TOLERANCE_MS} ms tolerance\n`);
console.log("| Record | Beats | Missed | Extra | Found % | Correct % | BPM error |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: |");
for (const record of records) {
  const [data, annotations, header] = await Promise.all([file(`${record}.dat`), file(`${record}.atr`), file(`${record}.hea`)]);
  const rate = Number(header.toString().split("\n")[0].split(" ")[2]);
  const expected = beats(annotations).map((n) => (n * 1000) / rate);
  const detector = new BeatDetector(rate);
  firstSignal(data).forEach((v, i) => detector.addSample((i * 1000) / rate, v));
  const { hits, missed, extra } = match(detector.peaks, expected);
  total.beats += expected.length;
  total.hits += hits;
  total.missed += missed;
  total.extra += extra;
  const error = meanRate(detector.peaks) - meanRate(expected);
  row(record, expected.length, missed, extra, hits, error.toFixed(1));
}
row("**All**", total.beats, total.missed, total.extra, total.hits, "");

function row(name, count, missed, extra, hits, error) {
  const percent = (n, of) => ((100 * n) / of).toFixed(2);
  console.log(`| ${name} | ${count} | ${missed} | ${extra} | ${percent(hits, count)} | ${percent(hits, hits + extra)} | ${error} |`);
}
