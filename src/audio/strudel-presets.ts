// Starter patterns for the Strudel music source. All of them use Strudel's built-in synths only,
// so they render without loading samples from the network. Written for this app.

export interface StrudelPreset {
  readonly id: string;
  readonly name: string;
  readonly code: string;
}

/** Sounds Strudel makes without loading anything (superdough's built-in synths and noises). */
export const OFFLINE_SOUNDS: ReadonlySet<string> = new Set([
  'sine', 'sin', 'square', 'sqr', 'sawtooth', 'saw', 'triangle', 'tri', 'user', 'one',
  'sbd', 'supersaw', 'bytebeat', 'pulse', 'bus',
  'white', 'pink', 'brown', 'crackle',
]);

export const STRUDEL_PRESETS: readonly StrudelPreset[] = [
  {
    id: 'warehouse',
    name: 'Warehouse',
    code: `// One cycle = one bar. Edit, then press Render.
stack(
  s("sbd*4").decay(.35).gain(1),
  s("white*8").decay(.04).sustain(0).hpf(7000).gain("[.18 .4]*4"),
  s("~ white ~ white").decay(.18).sustain(0).hpf(2500).room(.3).gain(.35),
  note("<c1 c1 eb1 c1 g0 c1 bb0 c1>*8").s("sawtooth")
    .lpf(sine.range(300, 1400).slow(8)).lpq(8)
    .decay(.12).sustain(0).gain(.5),
  note("<[c4,eb4,g4] ~ ~ [bb3,d4,g4]>").s("supersaw")
    .lpf(1800).release(.4).room(.6).gain(.16)
)`,
  },
  {
    id: 'acid',
    name: 'Acid line',
    code: `stack(
  s("sbd*4").decay(.4),
  s("[~ white]*4").decay(.05).sustain(0).hpf(6000).gain(.35),
  s("white*16").decay(.02).sustain(0).hpf(10000).gain(.1),
  note("c2 c2 [c3 c2] eb2 c2 [g2 c2] bb1 c2").s("sawtooth")
    .lpf(perlin.range(250, 2400).slow(4)).lpq(14)
    .decay(.15).sustain(0).gain(.45).delay(.25)
)`,
  },
  {
    id: 'minimal',
    name: 'Minimal',
    code: `stack(
  s("sbd*4").decay(.3),
  s("~ ~ white ~").decay(.08).sustain(0).hpf(3000).gain(.3),
  s("[~ pink]*4").decay(.03).sustain(0).hpf(8000).gain(.2),
  note("<g1 [~ g1] g1 [g1 bb1]>*4").s("sine").decay(.2).sustain(0).gain(.8),
  note("g4 ~ [~ d5] ~ bb4 ~ ~ f4").s("triangle").slow(2)
    .decay(.1).sustain(0).room(.5).gain(.22)
)`,
  },
  {
    id: 'breakdown',
    name: 'Breakdown',
    code: `stack(
  s("white*16").decay(.03).sustain(0).hpf(9000).gain(sine.range(.04, .22).slow(4)),
  note("<[c3,g3,eb4] [ab2,eb3,c4] [bb2,f3,d4] [g2,d3,bb3]>").s("supersaw")
    .attack(.3).release(1.5).lpf(1200).room(.8).gain(.2),
  note("<c2 ab1 bb1 g1>").s("sine").attack(.05).release(1).gain(.6)
)`,
  },
];

export const DEFAULT_STRUDEL_PRESET = STRUDEL_PRESETS[0];

export function presetById(id: string): StrudelPreset | undefined {
  return STRUDEL_PRESETS.find((p) => p.id === id);
}
