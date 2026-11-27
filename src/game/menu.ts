// The "Chơi" tab: one card per level with its look, lock state, best run and a start button.
import { TRACKS } from '../audio/tracks';
import { SCENES } from '../scenes';
import type { LevelDef } from './levels';
import { isUnlocked, type Progress } from './progress';

const pct = (v: number): string => `${Math.round(v * 100)}%`;
/** Space kept between a revealed level card and the picture above it or the tab bar below it, px. */
const REVEAL_GAP = 8;

function text<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, value: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = value;
  return node;
}

function bestLine(level: LevelDef, p: Progress): string {
  const best = p.best[level.id];
  if (!best) return 'Not played yet';
  const cleared = p.cleared.includes(level.id) ? ', cleared' : '';
  return `Best: grade ${best.grade}, ${best.score.toLocaleString('en-US')} pts, ${pct(best.accuracy)}${cleared}`;
}

function card(level: LevelDef, prev: LevelDef | undefined, open: boolean, p: Progress, onStart: (id: string) => void): HTMLElement {
  const box = document.createElement('div');
  box.className = `dz-level${open ? '' : ' locked'}`;
  box.dataset.level = level.id;
  const head = document.createElement('div');
  head.className = 'dz-level-head';
  head.append(text('strong', 'dz-level-name', level.name), text('span', 'dz-level-diff', level.difficulty));
  const meta = `${SCENES[level.scene].name} · ${TRACKS[level.track].name} · ${level.bpm} BPM · ${level.chart.length} notes`;
  box.append(head, text('p', 'hint', level.blurb), text('p', 'dz-level-meta', meta), text('p', 'dz-level-best', bestLine(level, p)));
  if (!open) {
    box.append(text('p', 'dz-level-lock', `Locked: clear ${prev?.name ?? 'the previous level'} to unlock`));
    return box;
  }
  const start = text('button', 'primary', 'Start');
  start.type = 'button';
  start.dataset.ownAudio = '';
  start.dataset.start = level.id;
  start.addEventListener('click', () => onStart(level.id));
  // Pass mark and start button share a row, so a card stays short enough to fit a phone's gap.
  const foot = document.createElement('div');
  foot.className = 'dz-level-foot';
  foot.append(text('p', 'hint', `Clear it with ${pct(level.pass)} accuracy or more.`), start);
  box.append(foot);
  return box;
}

export function renderMenu(root: HTMLElement, levels: readonly LevelDef[], p: Progress, onStart: (id: string) => void): void {
  const ids = levels.map((l) => l.id);
  root.replaceChildren(...levels.map((l, i) => card(l, levels[i - 1], isUnlocked(p, ids, l.id), p, onStart)));
}

/**
 * On a phone the picture sticks to the top and the tab bar is fixed at the bottom, so a level card can
 * open hidden behind either. This scrolls the page so the furthest open level, start button first,
 * sits in the gap between them. Wide screens scroll the panel on their own and are left alone.
 */
export function revealLevels(root: HTMLElement): void {
  const stage = document.querySelector('.stage');
  if (!stage || getComputedStyle(stage).position !== 'sticky') return;
  const open = [...root.querySelectorAll<HTMLElement>('.dz-level')].filter((c) => c.querySelector('[data-start]'));
  const target = open[open.length - 1];
  if (!target) return;
  const tabs = document.querySelector('.tabs');
  const floor = tabs && getComputedStyle(tabs).position === 'fixed' ? tabs.getBoundingClientRect().top : window.innerHeight;
  const top = stage.getBoundingClientRect().bottom + REVEAL_GAP;
  const bottom = floor - REVEAL_GAP;
  const card = target.getBoundingClientRect();
  const button = target.querySelector('[data-start]')?.getBoundingClientRect() ?? card;
  // Card top just under the picture, unless that leaves its button under the tab bar.
  let dy = card.top - top;
  if (button.bottom - dy > bottom) dy = button.bottom - bottom;
  if (Math.abs(dy) > 1) window.scrollBy({ top: dy });
}
