// Renders the built-in techno track ("Techno kho hàng") as per-instrument stems for a DAW.
//
//   node qa/export_ableton_stems.mjs <out dir> [bpm=132] [sampleRate=48000]
//
// Writes <out>/Samples/Stems/NN Name.wav (24-bit stereo), <out>/Samples/Stems/00 Master (game).wav
// (the mastered mix exactly as the game plays it), <out>/MIDI/<part>.mid and <out>/stems.json
// (stem list, trim, notes per part) for qa/build_ableton_set.py. The TypeScript sources are loaded
// through Vite's SSR loader, so no extra tooling is needed.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';

const STEMS = [
  ['kick', 'Kick'],
  ['rumble', 'Rumble'],
  ['hats', 'Hats + Ride'],
  ['clap', 'Clap'],
  ['metal', 'Metal 3-3-2'],
  ['fill', 'Snare Fill'],
  ['crash', 'Crash'],
  ['bass', 'Bass'],
  ['stab', 'Stab'],
  ['lead', 'Lead'],
  ['pad', 'Pad'],
  ['riser', 'Riser'],
];
const MIDI_PARTS = ['bass', 'stab', 'lead', 'pad'];
const CEILING = 10 ** (-1 / 20);
const PPQ = 480;

const [outDir, bpmArg, srArg] = process.argv.slice(2);
if (!outDir) throw new Error('usage: node qa/export_ableton_stems.mjs <out dir> [bpm] [sampleRate]');
const bpm = Number(bpmArg ?? 132);
const sr = Number(srArg ?? 48000);

function wav24(left, right, rate, gain) {
  const n = left.length;
  const buf = Buffer.alloc(44 + n * 6);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 6, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 6, 28);
  buf.writeUInt16LE(6, 32);
  buf.writeUInt16LE(24, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 6, 40);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (const ch of [left, right]) {
      const v = Math.max(-1, Math.min(1, ch[i] * gain));
      buf.writeIntLE(Math.round(v * 8388607), o, 3);
      o += 3;
    }
  }
  return buf;
}

const peakOf = (l, r) => {
  let p = 0;
  for (let i = 0; i < l.length; i++) p = Math.max(p, Math.abs(l[i]), Math.abs(r[i]));
  return p;
};

function vlq(v) {
  const bytes = [v & 0x7f];
  for (v >>= 7; v > 0; v >>= 7) bytes.unshift((v & 0x7f) | 0x80);
  return bytes;
}

function midiFile(name, notes) {
  const events = [];
  for (const n of notes) {
    const on = Math.round(n.beat * PPQ);
    const off = Math.max(on + 1, Math.round((n.beat + n.beats) * PPQ));
    events.push([on, 1, [0x90, n.pitch, n.vel]], [off, 0, [0x80, n.pitch, 0]]);
  }
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const tempo = Math.round(60_000_000 / bpm);
  const track = [0, 0xff, 0x51, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255];
  const title = Buffer.from(name, 'utf8');
  track.push(0, 0xff, 0x03, ...vlq(title.length), ...title);
  let t = 0;
  for (const [at, , msg] of events) {
    track.push(...vlq(at - t), ...msg);
    t = at;
  }
  track.push(0, 0xff, 0x2f, 0);
  const head = Buffer.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, (PPQ >> 8) & 255, PPQ & 255]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(track.length);
  return Buffer.concat([head, Buffer.from('MTrk'), len, Buffer.from(track)]);
}

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const techno = await server.ssrLoadModule('/src/audio/track-techno.ts');
  const master = await server.ssrLoadModule('/src/audio/master.ts');
  const tracks = await server.ssrLoadModule('/src/audio/tracks.ts');
  const { TECHNO, renderTechnoParts } = techno;

  const notes = Object.fromEntries(MIDI_PARTS.map((p) => [p, []]));
  const full = renderTechnoParts(bpm, sr, { onNote: (n) => notes[n.part].push(n) });
  const curve = master.masterGainCurve(full, TECHNO.drive, sr);

  const stems = STEMS.map(([part, name]) => {
    const raw = renderTechnoParts(bpm, sr, { keep: (p) => p === part });
    const l = new Float32Array(curve.length);
    const r = new Float32Array(curve.length);
    for (let i = 0; i < l.length; i++) {
      l[i] = (raw.drums.l[i] + raw.music.l[i]) * curve[i];
      r[i] = (raw.drums.r[i] + raw.music.r[i]) * curve[i];
    }
    return { part, name, l, r };
  });

  const sumL = new Float32Array(curve.length);
  const sumR = new Float32Array(curve.length);
  for (const s of stems) for (let i = 0; i < sumL.length; i++) { sumL[i] += s.l[i]; sumR[i] += s.r[i]; }
  const loudest = Math.max(peakOf(sumL, sumR), ...stems.map((s) => peakOf(s.l, s.r)));
  const trim = Math.min(1, CEILING / loudest);

  const stemDir = join(outDir, 'Samples', 'Stems');
  const midiDir = join(outDir, 'MIDI');
  mkdirSync(stemDir, { recursive: true });
  mkdirSync(midiDir, { recursive: true });

  const mastered = tracks.renderTrack('techno', bpm, sr, 'full');
  const files = [{ part: 'master', name: 'Master (game)', file: '00 Master (game).wav', peak: peakOf(mastered.left, mastered.right) }];
  writeFileSync(join(stemDir, files[0].file), wav24(mastered.left, mastered.right, sr, 1));
  stems.forEach((s, k) => {
    const file = `${String(k + 1).padStart(2, '0')} ${s.name}.wav`;
    writeFileSync(join(stemDir, file), wav24(s.l, s.r, sr, trim));
    files.push({ part: s.part, name: s.name, file, peak: peakOf(s.l, s.r) * trim });
  });

  const midi = {};
  for (const part of MIDI_PARTS) {
    const top = Math.max(...notes[part].map((n) => n.velocity));
    midi[part] = notes[part].map((n) => ({
      beat: n.beat,
      pitch: n.pitch,
      beats: n.beats,
      vel: Math.max(1, Math.min(127, Math.round(40 + (87 * n.velocity) / top))),
    }));
    writeFileSync(join(midiDir, `${part}.mid`), midiFile(part, midi[part]));
  }

  const meta = {
    title: 'Techno kho hang',
    bpm,
    sampleRate: sr,
    beats: TECHNO.beats,
    samples: curve.length,
    trimDb: 20 * Math.log10(trim),
    sections: TECHNO.sections,
    stems: files,
    midi,
  };
  writeFileSync(join(outDir, 'stems.json'), JSON.stringify(meta, null, 1));
  console.log(`stems ${files.length}, trim ${meta.trimDb.toFixed(2)} dB, ${(curve.length / sr).toFixed(2)} s`);
  for (const f of files) console.log(`  ${f.file}  peak ${(20 * Math.log10(f.peak || 1e-9)).toFixed(1)} dBFS`);
  for (const p of MIDI_PARTS) console.log(`  MIDI ${p}: ${midi[p].length} notes`);
} finally {
  await server.close();
}
