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
  {
    id: 'peaktime',
    name: 'Techno: Peak time roller',
    code: `// Peak-time roller in F minor. Breakdown at bar 17, snare roll, drop at bar 21.
const groove = "<1@16 0@4 1@12>"
const lift = "<0@16 1@4 0@12>"
stack(
  s("sbd*4").decay(.42).pdecay(.35).penv(40).gain(1).mask(groove),
  // rumble: the kick sent only into a dark room
  s("sbd*4").decay(.7).lpf(140).room(1).roomsize(2.5).dry(0).orbit(2).gain(.7).mask(groove),
  s("[~ white]*4").decay(.09).sustain(0).hpf(7500).gain(.6),
  s("white*16").decay(.025).sustain(0).hpf(9500).gain("[.14 .28 .18 .36]*4"),
  s("~ white ~ white").bpf(1600).decay(.16).sustain(0).room(.25).roomsize(1.2).orbit(3).gain(1.4),
  note("[~ f1 f1 f1]*4").transpose("<0@8 3@4 -2@4 0@8 5@2 3@2 -2@4>")
    .s("sawtooth").lpf(420).lpenv(1.5).lpdecay(.07).lpsustain(0)
    .decay(.1).sustain(0).gain(1.3).mask(groove),
  note("[f3,ab3,c4,eb4]").struct("x(5,16,2)").s("sawtooth")
    .lpf(sine.range(600, 2600).slow(16)).lpq(6).decay(.14).sustain(0)
    .delay(.35).delaysync(3/16).delayfeedback(.45).room(.4).roomsize(3).orbit(4).gain(.38),
  note("<[f2,c3,ab3,eb4]@2 [db2,ab2,f3,c4]@2>").s("supersaw")
    .attack(1).release(2).lpf(900).room(.7).roomsize(4).orbit(5).gain(.2).mask(lift),
  s("white*16").hpf(saw.range(400, 9000).slow(4)).decay(.06).sustain(0)
    .gain(saw.range(.05, .7).slow(4)).mask(lift),
  s("white*16").bpf(2200).decay(.08).sustain(0).gain(saw.range(.2, 1.6)).mask("<0@19 1 0@12>")
)`,
  },
  {
    id: 'acid303',
    name: 'Techno: Acid 303',
    code: `// Acid in A minor: a ladder filter with a squelchy envelope that opens over 16 bars.
const line = "<[a1 a1 a2 a1 [~ a1] c2 a1 g2 a1 e2 a1 [a2 a1] ~ g1 a1 c2] [a1 a1 a2 a1 [~ a1] c2 a1 g2 a1 e2 a1 [a2 a1] ~ c3 b2 g2]>"
stack(
  s("sbd*4").decay(.4).pdecay(.3).gain(1),
  s("sbd*4").decay(.6).lpf(150).room(1).roomsize(2).dry(0).orbit(2).gain(.6),
  s("~ white ~ white").bpf(1400).decay(.15).sustain(0).room(.3).roomsize(1).orbit(3).gain(1.6).mask("<0@4 1@28>"),
  s("[~ white]*4").decay(.08).sustain(0).hpf(8000).gain(.7),
  s("white*16").decay(.02).sustain(0).hpf(11000).gain(.33).mask("<0@8 1@24>"),
  note(line).s("sawtooth").ftype("ladder")
    .lpf(sine.range(220, 760).slow(16)).lpq(26)
    .lpenv("4 2 2 5 2 3 2 5 2 2 4 2 2 3 2 5").lpdecay(.14).lpsustain(0)
    .decay(.16).sustain(.3).release(.03).distort(1).distortvol(.55)
    .delay(.2).delaysync(3/16).delayfeedback(.35).orbit(4).gain(1.1)
)`,
  },
  {
    id: 'dub',
    name: 'Techno: Dub chords',
    code: `// Dub techno in D minor: one chord through a long delay, sub bass and vinyl crackle.
const chords = "<[d3,f3,a3,c4,e4]@8 [bb2,d3,f3,a3,c4]@4 [g2,bb2,d3,f3,a3]@4>"
stack(
  s("sbd*4").decay(.5).pdecay(.5).penv(30).gain(.9),
  s("[~ white]*4").decay(.1).sustain(0).hpf(7000).gain(.4),
  s("white*16").decay(.02).sustain(0).hpf(9000).gain("[.1 .2]*8").pan(sine.slow(3)),
  note("e5").s("square").struct("x(3,8,1)").decay(.025).sustain(0).hpf(1500).gain(.8).mask("<0@4 1@28>"),
  note(chords).struct("<[~ x ~ ~ ~ ~ x ~] [~ x ~ ~ ~ x ~ ~]>").s("sawtooth")
    .lpf(perlin.range(500, 1600).slow(8)).lpq(4).lpenv(2).lpdecay(.15).lpsustain(0)
    .decay(.25).sustain(0).delay(.6).delaysync(3/16).delayfeedback(.62)
    .room(.6).roomsize(5).orbit(3).gain(.5),
  note("<d2@8 bb1@4 g1@4>").struct("[~ x]*4").s("sine").decay(.18).sustain(.2).gain(1),
  s("crackle").hpf(1500).gain(3)
)`,
  },
  {
    id: 'hypnotic',
    name: 'Techno: Hypnotic Berlin',
    code: `// Hypnotic Berlin style: rumble kick, FM percussion on euclid rhythms in C phrygian.
stack(
  s("sbd*4").decay(.38).pdecay(.3).penv(44).gain(1),
  s("sbd*4").decay(.8).lpf(120).room(1).roomsize(3).dry(0).orbit(2).gain(.75),
  s("white*16").decay("[.02 .02 .05 .02]*4").sustain(0).hpf(9000).gain("[.3 .18 .48 .18]*4"),
  s("[~ white]*4").decay(.12).sustain(0).hpf(6500).gain(.55).mask("<0@8 1@24>"),
  s("~ white ~ white").bpf(1000).decay(.2).sustain(0).room(.5).roomsize(3).orbit(3).gain(1.5).mask("<0@4 1@28>"),
  n(irand(8)).struct("x(7,16,2)").ribbon(3, 2).scale("C3:phrygian")
    .s("sine").fm(3.5).fmh(1.41).decay(.07).sustain(0).pan(rand)
    .delay(.3).delaysync(3/16).delayfeedback(.4).orbit(4).gain(.9),
  note("<c5 db5>").s("square").fm(6).fmh(2.71).struct("x(5,16,4)")
    .decay(.03).sustain(0).hpf(2000).gain(.35).mask("<0@4 1@28>"),
  note("c2").struct("[~ x ~ x]*4").s("sawtooth")
    .lpf(sine.range(180, 600).slow(16)).lpenv(2).lpdecay(.06).lpsustain(0)
    .decay(.09).sustain(0).gain(1.4),
  note("[c3,g3,db4]").slow(8).s("triangle").attack(2).release(3)
    .room(.8).roomsize(3).orbit(3).gain(.12)
)`,
  },
  {
    id: 'detroit',
    name: 'Techno: Detroit strings',
    code: `// Detroit techno in F minor: warm chord stabs, a moving bass, strings from bar 9.
const chords = "<[f3,ab3,c4,eb4,g4]@2 [db3,f3,ab3,c4,eb4]@2 [eb3,g3,bb3,d4,f4]@2 [c3,eb3,g3,bb3,d4]@2>"
stack(
  s("sbd*4").decay(.35).pdecay(.25).gain(.95),
  s("~ white ~ white").bpf(1800).decay(.13).sustain(0).room(.3).roomsize(1.4).orbit(3).gain(2),
  s("white*16").decay(.03).sustain(0).hpf(8000).gain("[.15 .3 .2 .38]*4"),
  s("[~ white]*4").decay(.1).sustain(0).hpf(9000).gain(.5),
  note(chords).struct("x ~ ~ x ~ ~ x ~ ~ ~ x ~ x ~ ~ ~").s("sawtooth")
    .lpf(1100).lpenv(1.5).lpdecay(.18).lpsustain(.2).decay(.2).sustain(0).release(.1)
    .delay(.25).delaysync(3/8).delayfeedback(.3).room(.4).roomsize(2).orbit(4).gain(.4),
  note(chords).s("supersaw").attack(.6).release(1.5).lpf(2400)
    .room(.6).roomsize(4).orbit(5).gain(.13).mask("<0@8 1@24>"),
  note("<f1@2 db1@2 eb1@2 c1@2>").struct("~ x ~ x ~ ~ x ~ ~ x ~ x ~ ~ x ~")
    .transpose("[0 12 0 0 12 0 0 12]*2").s("square").lpf(500).lpenv(2).lpdecay(.1).lpsustain(0)
    .decay(.12).sustain(0).gain(.9),
  n("<[0 ~ 2 4] [~ 4 ~ 7] [6 ~ 4 2] [~ 2 0 ~]>").scale("F4:minor").s("triangle")
    .decay(.2).sustain(0).delay(.4).delaysync(3/16).delayfeedback(.45).orbit(4)
    .gain(.6).mask("<0@16 1@16>")
)`,
  },
  {
    id: 'industrial',
    name: 'Techno: Industrial hard',
    code: `// Hard industrial techno, best at 135+: distorted kick, rumble, crushed hats, metal hits.
stack(
  s("sbd*4").decay(.45).penv(48).pdecay(.22).distort(1.6).distortvol(.6).gain(1)
    .lastOf(8, x => x.ply("1 1 2 [2 4]")),
  s("sbd*4").decay(.9).lpf(110).room(1).roomsize(2).dry(0).orbit(2).gain(.9),
  s("white*16").decay(.03).sustain(0).hpf(6000).crush(5).gain("[.25 .5]*8"),
  s("[~ white]*4").decay(.14).sustain(0).hpf(5000).crush(4).gain(1.2),
  s("~ white ~ white").bpf(900).decay(.22).sustain(0).distort(2).distortvol(.4)
    .room(.5).roomsize(2.5).orbit(3).gain(1.1).mask("<0@4 1@28>"),
  note("<c5 c5 c5 gb5>").s("square").fm(8).fmh(1.73).struct("x(3,8,2)")
    .decay(.06).sustain(0).hpf(800).coarse(4).gain(.55),
  s("brown").slow(4).lpf(sine.range(200, 1200).slow(8)).attack(1).release(1)
    .room(.5).roomsize(2.5).orbit(3).gain(.9)
)`,
  },
  {
    id: 'minimalgroove',
    name: 'Techno: Minimal groove',
    code: `// Minimal groove in A minor: swung 16ths, sine blips, rim clicks and delay throws.
stack(
  s("sbd*4").decay(.28).pdecay(.2).gain(.95),
  s("[~ white]*4").decay(.06).sustain(0).hpf(7000).gain(.6),
  s("white*16").decay(.015).sustain(0).hpf(10000).gain("[.2 .4 .28 .48]*4").swingBy(1/3, 8),
  note("a5").s("square").struct("~ x ~ ~ x ~ ~ x ~ ~ x ~ ~ ~ x ~").swingBy(1/3, 8)
    .decay(.02).sustain(0).hpf(2000).gain(.8),
  s("~ white").bpf(2400).decay(.1).sustain(0).room(.3).roomsize(1.5).orbit(3).gain(1.8).mask("<0@4 1@28>"),
  n("<[0 ~ ~ 0 ~ 3 ~ ~] [0 ~ 7 ~ ~ 5 ~ 3]>").scale("A1:minor").s("sine")
    .decay(.12).sustain(0).gain(1.4),
  n("0 ~ 4 ~ ~ 7 ~ 4").scale("A4:minor").s("triangle").degradeBy(.4).ribbon(1, 2)
    .decay(.08).sustain(0).delay(.4).delaysync(3/16).delayfeedback(.5).orbit(4)
    .gain(.8).mask("<0@8 1@24>"),
  s("pink*8").vowel("<a e i o>").decay(.04).sustain(0).gain(.8).mask("<0@16 1@16>")
)`,
  },
  {
    id: 'melodic',
    name: 'Techno: Melodic arp',
    code: `// Melodic techno in A minor (Am F C G): rolling arp, big pad, breakdown at bar 13, hook from bar 17.
const prog = "<A2:minor@2 F2:lydian@2 C3:major@2 G2:mixolydian@2>"
const low = "<A1:minor@2 F1:lydian@2 C2:major@2 G1:mixolydian@2>"
const groove = "<1@12 0@4 1@16>"
const hats = "<0@4 1@8 0@4 1@16>"
stack(
  s("sbd*4").decay(.4).pdecay(.3).penv(38).gain(1).mask(groove),
  s("sbd*4").decay(.6).lpf(130).room(1).roomsize(2.5).dry(0).orbit(2).gain(.6).mask(groove),
  s("~ white ~ white").bpf(1500).decay(.14).sustain(0).room(.3).roomsize(1.2).orbit(3).gain(2).mask(hats),
  s("[~ white]*4").decay(.09).sustain(0).hpf(8000).gain(.55).mask(hats),
  s("white*16").decay(.02).sustain(0).hpf(10500).gain("[.2 .4]*8"),
  n("[~ 0 0 0]*4").scale(low).s("sawtooth").lpf(380).lpenv(1.5).lpdecay(.08).lpsustain(0)
    .decay(.1).sustain(0).gain(1.25).mask(groove),
  n("0 2 4 7 9 7 4 2 0 2 4 7 11 7 4 2").scale(prog).s("sawtooth")
    .lpf("<600@4 900@4 1300@4 1800@4 3000@12 1600@4>").lpenv(2).lpdecay(.1).lpsustain(0)
    .decay(.15).sustain(0).pan(sine.slow(4))
    .delay(.3).delaysync(3/16).delayfeedback(.45).room(.5).roomsize(4).orbit(4).gain(.9),
  n("[0,2,4,6]").slow(2).scale(prog).s("supersaw").attack(.8).release(2).lpf(1500)
    .room(.7).roomsize(5).orbit(5).gain(.2),
  n("<[7 ~ 6 4] [~ 4 ~ 2] [4 ~ 2 ~] [2 ~ 0 ~]>").scale(prog).s("supersaw")
    .decay(.3).sustain(.4).release(.4).lpf(2800).delay(.35).delaysync(3/8).delayfeedback(.35)
    .room(.7).roomsize(5).orbit(5).gain(.6).mask("<0@16 1@16>")
)`,
  },
];

export const DEFAULT_STRUDEL_PRESET = STRUDEL_PRESETS[0];

export function presetById(id: string): StrudelPreset | undefined {
  return STRUDEL_PRESETS.find((p) => p.id === id);
}
