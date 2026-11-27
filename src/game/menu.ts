// The "Chơi" tab: one card per level with its look, lock state, best run and a start button.
import { TRACKS } from '../audio/tracks';
import { SCENES } from '../scenes';
import type { LevelDef } from './levels';
import { isUnlocked, type Progress } from './progress';

const pct = (v: number): string => `${Math.round(v * 100)}%`;

function text<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, value: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = value;
  return node;
}

function bestLine(level: LevelDef, p: Progress): string {
  const best = p.best[level.id];
  if (!best) return 'Chưa chơi';
  const cleared = p.cleared.includes(level.id) ? ', đã qua' : '';
  return `Kỷ lục: hạng ${best.grade}, ${best.score.toLocaleString('vi-VN')} điểm, ${pct(best.accuracy)}${cleared}`;
}

function card(level: LevelDef, prev: LevelDef | undefined, open: boolean, p: Progress, onStart: (id: string) => void): HTMLElement {
  const box = document.createElement('div');
  box.className = `dz-level${open ? '' : ' locked'}`;
  box.dataset.level = level.id;
  const head = document.createElement('div');
  head.className = 'dz-level-head';
  head.append(text('strong', 'dz-level-name', level.name), text('span', 'dz-level-diff', level.difficulty));
  const meta = `${SCENES[level.scene].name} · ${TRACKS[level.track].name} · ${level.bpm} BPM · ${level.chart.length} nốt`;
  box.append(head, text('p', 'hint', level.blurb), text('p', 'dz-level-meta', meta), text('p', 'dz-level-best', bestLine(level, p)));
  if (!open) {
    box.append(text('p', 'dz-level-lock', `Khoá: qua màn ${prev?.name ?? 'trước'} để mở`));
    return box;
  }
  const start = text('button', 'primary wide', 'Bắt đầu');
  start.type = 'button';
  start.dataset.ownAudio = '';
  start.dataset.start = level.id;
  start.addEventListener('click', () => onStart(level.id));
  box.append(text('p', 'hint', `Qua màn khi độ chính xác từ ${pct(level.pass)}.`), start);
  return box;
}

export function renderMenu(root: HTMLElement, levels: readonly LevelDef[], p: Progress, onStart: (id: string) => void): void {
  const ids = levels.map((l) => l.id);
  root.replaceChildren(...levels.map((l, i) => card(l, levels[i - 1], isUnlocked(p, ids, l.id), p, onStart)));
}
