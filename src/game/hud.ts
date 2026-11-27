// Level mode heads-up display, drawn in DOM over the picture: score, combo, accuracy, song progress,
// the note lane with its hit target, the count-in and the judgement pops. No three.js here.
import type { Note } from './chart';
import type { Judgement } from './judge';

/** Beats of song the lane shows ahead of the hit target. */
const LOOKAHEAD = 4;
/** Beats a judged or passed note stays on the lane while it fades. */
const TRAIL = 0.6;
/** Hit target position as a share of the lane width. */
const TARGET_AT = 0.12;
const DOT_POOL = 40;
const MISS_FLASH_MS = 240;
/** The count-in word that lands on the first beat of play. */
export const GO_TEXT = 'Vào!';
const COUNT_PULSE_MS = 260;

export const JUDGEMENT_TEXT: Readonly<Record<Judgement, string>> = { perfect: 'Hoàn hảo', good: 'Tốt', miss: 'Trượt' };

export interface HudFrame {
  readonly beat: number;
  readonly countIn: number;
  readonly length: number;
  readonly notes: readonly Note[];
  readonly marks: readonly (Judgement | null)[];
  readonly score: number;
  readonly combo: number;
  readonly multiplier: number;
  /** 0..1 */
  readonly accuracy: number;
}

export interface Hud {
  show(title: string): void;
  hide(): void;
  setLoading(text: string): void;
  update(f: HudFrame): void;
  pop(j: Judgement, offsetMs: number | null): void;
  missFlash(): void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = cls;
  if (text) node.textContent = text;
  return node;
};

/** What the count-in shows at beat `b`: 4, 3, 2, 1, then "Vào!" for a moment, then nothing. */
export function countInText(b: number, countIn: number): string {
  if (b < 0) return 'Sẵn sàng';
  if (b < countIn) return String(countIn - Math.floor(b));
  return b < countIn + 0.75 ? GO_TEXT : '';
}

/** True for the texts that land on a beat (the numbers and "Vào!"), which get a pulse. */
const onBeat = (text: string): boolean => text === GO_TEXT || /^\d+$/.test(text);

function buildDom(viewport: HTMLElement, onQuit: () => void) {
  const root = el('div', 'dz-hud hidden');
  root.setAttribute('aria-hidden', 'true');
  const top = el('div', 'dz-top');
  const title = el('span', 'dz-title');
  const score = el('span', 'dz-score', '0');
  const combo = el('span', 'dz-combo');
  const acc = el('span', 'dz-acc', '100%');
  top.append(title, score, combo, acc);
  const bar = el('div', 'dz-progress');
  const fill = el('div', 'dz-progress-fill');
  bar.append(fill);
  const lane = el('div', 'dz-lane');
  const target = el('div', 'dz-target');
  const ring = el('div', 'dz-ring');
  const dots = Array.from({ length: DOT_POOL }, () => el('div', 'dz-dot'));
  lane.append(...dots, target, ring);
  const count = el('div', 'dz-count');
  const pop = el('div', 'dz-pop');
  const popText = el('span', 'dz-pop-text');
  const popOff = el('span', 'dz-pop-off');
  pop.append(popText, popOff);
  const quit = el('button', 'dz-quit', 'Thoát (Esc)');
  quit.type = 'button';
  quit.addEventListener('click', onQuit);
  root.append(top, bar, count, pop, lane, quit);
  viewport.append(root);
  return { root, title, score, combo, acc, fill, lane, ring, dots, count, pop, popText, popOff };
}

type Dom = ReturnType<typeof buildDom>;

function placeDots(d: Dom, laneW: number, f: HudFrame): void {
  const x0 = laneW * TARGET_AT;
  const span = laneW - x0;
  let used = 0;
  for (const n of f.notes) {
    if (used >= DOT_POOL) break;
    const ahead = n.beat - f.beat;
    if (ahead < -TRAIL) continue;
    if (ahead > LOOKAHEAD) break;
    const mark = f.marks[n.index];
    const dot = d.dots[used++];
    const state = mark === null ? (ahead < 0 ? ' late' : '') : ` ${mark}`;
    const cls = `dz-dot ${n.kind}${state}`;
    if (dot.className !== cls) dot.className = cls;
    const x = mark === null || mark === 'miss' ? x0 + (ahead / LOOKAHEAD) * span : x0;
    dot.style.transform = `translate(${x.toFixed(1)}px, -50%)`;
    dot.style.opacity = ahead < 0 ? String(Math.max(0, 1 + ahead / TRAIL)) : '1';
  }
  for (let i = used; i < DOT_POOL; i++) if (d.dots[i].className !== 'dz-dot off-lane') d.dots[i].className = 'dz-dot off-lane';
}

/** The ring around the target shrinks onto it as the next open note arrives. */
function placeRing(d: Dom, f: HudFrame): void {
  const next = f.notes.find((n) => f.marks[n.index] === null && n.beat >= f.beat - 0.25);
  const ahead = next ? next.beat - f.beat : Infinity;
  if (!(ahead <= 1)) {
    d.ring.style.opacity = '0';
    return;
  }
  const k = Math.max(0, ahead);
  d.ring.style.opacity = String(Math.min(1, 1.2 - k));
  d.ring.style.transform = `translate(-50%, -50%) scale(${(1 + 1.6 * k).toFixed(3)})`;
  d.ring.classList.toggle('off', next?.kind === 'off');
}

export function createHud(viewport: HTMLElement, onQuit: () => void): Hud {
  const d = buildDom(viewport, onQuit);
  let laneW = 0;
  let lastScore = -1;
  let lastCombo = -1;
  let lastAcc = -1;
  let lastCount = '';
  let flashTimer: ReturnType<typeof setTimeout> | null = null;
  new ResizeObserver(() => {
    laneW = d.lane.clientWidth;
  }).observe(d.lane);

  const setCount = (text: string): void => {
    if (text === lastCount) return;
    lastCount = text;
    d.count.textContent = text;
    d.count.classList.toggle('go', text === GO_TEXT);
    d.count.classList.toggle('beat', onBeat(text));
    if (!onBeat(text)) return;
    d.count.getAnimations().forEach((a) => a.cancel());
    d.count.animate(
      [
        { opacity: 1, transform: 'translate(-50%, -50%) scale(1.45)' },
        { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: 0.45 },
        { opacity: 0.85, transform: 'translate(-50%, -50%) scale(0.98)' },
      ],
      { duration: COUNT_PULSE_MS, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
    );
  };

  return {
    show(title) {
      d.title.textContent = title;
      lastScore = lastCombo = lastAcc = -1;
      lastCount = '';
      d.root.classList.remove('hidden');
      laneW = d.lane.clientWidth;
    },
    hide() {
      d.root.classList.add('hidden');
      viewport.classList.remove('dz-miss');
    },
    setLoading(text) {
      setCount(text);
    },
    update(f) {
      if (f.score !== lastScore) d.score.textContent = (lastScore = f.score).toLocaleString('vi-VN');
      if (f.combo !== lastCombo) {
        lastCombo = f.combo;
        d.combo.textContent = f.combo > 1 ? `Chuỗi ${f.combo}${f.multiplier > 1 ? ` · x${f.multiplier}` : ''}` : '';
        d.combo.dataset.tier = String(f.multiplier - 1);
      }
      const accPct = Math.round(f.accuracy * 100);
      if (accPct !== lastAcc) d.acc.textContent = `${(lastAcc = accPct)}%`;
      d.fill.style.transform = `scaleX(${Math.min(1, Math.max(0, f.beat / f.length)).toFixed(4)})`;
      setCount(countInText(f.beat, f.countIn));
      placeDots(d, laneW, f);
      placeRing(d, f);
    },
    pop(j, offsetMs) {
      d.popText.textContent = JUDGEMENT_TEXT[j];
      d.popOff.textContent =
        offsetMs === null || j === 'perfect' ? '' : `${offsetMs < 0 ? 'sớm' : 'trễ'} ${Math.abs(Math.round(offsetMs))} ms`;
      d.pop.className = `dz-pop ${j}`;
      d.pop.getAnimations().forEach((a) => a.cancel());
      d.pop.animate(
        [
          { opacity: 1, transform: 'translate(-50%, 0) scale(1.25)' },
          { opacity: 1, transform: 'translate(-50%, -4px) scale(1)', offset: 0.25 },
          { opacity: 0, transform: 'translate(-50%, -14px) scale(0.96)' },
        ],
        { duration: 520, easing: 'ease-out', fill: 'forwards' },
      );
    },
    missFlash() {
      viewport.classList.remove('dz-miss');
      void viewport.offsetWidth;
      viewport.classList.add('dz-miss');
      if (flashTimer) clearTimeout(flashTimer);
      flashTimer = setTimeout(() => viewport.classList.remove('dz-miss'), MISS_FLASH_MS);
    },
  };
}
