// The results card at the end of a level: grade, score, combo, hit counts, pass or fail and what
// it unlocked. A fixed modal over the page, so it reads the same on a phone and on a wide screen.
import type { Counts, Grade } from './judge';

export interface ResultView {
  readonly levelName: string;
  readonly grade: Grade;
  readonly score: number;
  readonly accuracy: number;
  readonly maxCombo: number;
  readonly counts: Counts;
  readonly passed: boolean;
  readonly passMark: number;
  readonly newBest: boolean;
  /** Name of the level this run just opened, if any. */
  readonly unlocked: string | null;
  /** Name of the next level when it is open and can be played right away. */
  readonly next: string | null;
}

export interface ResultActions {
  readonly retry: () => void;
  readonly next: () => void;
  readonly quit: () => void;
}

export interface Results {
  show(v: ResultView): void;
  hide(): void;
  isOpen(): boolean;
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;

function row(label: string, value: string, cls = ''): HTMLElement {
  const r = document.createElement('div');
  r.className = `dz-res-row ${cls}`.trim();
  const a = document.createElement('span');
  a.textContent = label;
  const b = document.createElement('strong');
  b.textContent = value;
  r.append(a, b);
  return r;
}

function button(text: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = text;
  // The game picks its own music; the page's first-gesture music start must not race it.
  b.dataset.ownAudio = '';
  b.addEventListener('click', onClick);
  return b;
}

function verdict(v: ResultView): string {
  if (!v.passed) return `Chưa qua màn. Cần độ chính xác từ ${pct(v.passMark)}.`;
  if (v.unlocked) return `Qua màn! Đã mở khoá: ${v.unlocked}.`;
  return 'Qua màn!';
}

export function createResults(a: ResultActions): Results {
  const back = document.createElement('div');
  back.className = 'dz-results hidden';
  back.setAttribute('role', 'dialog');
  back.setAttribute('aria-modal', 'true');
  back.setAttribute('aria-label', 'Kết quả');
  const card = document.createElement('div');
  card.className = 'dz-res-card';
  back.append(card);
  document.body.append(back);

  return {
    show(v) {
      const head = document.createElement('div');
      head.className = 'dz-res-head';
      const grade = document.createElement('div');
      grade.className = `dz-grade g-${v.grade}`;
      grade.textContent = v.grade;
      const name = document.createElement('div');
      name.className = 'dz-res-name';
      name.textContent = v.levelName;
      const score = document.createElement('div');
      score.className = 'dz-res-score';
      score.textContent = `${v.score.toLocaleString('vi-VN')} điểm${v.newBest ? ' · Kỷ lục mới' : ''}`;
      const titles = document.createElement('div');
      titles.append(name, score);
      head.append(grade, titles);
      const msg = document.createElement('p');
      msg.className = `dz-res-msg ${v.passed ? 'pass' : 'fail'}`;
      msg.textContent = verdict(v);
      const stats = document.createElement('div');
      stats.className = 'dz-res-stats';
      stats.append(
        row('Độ chính xác', pct(v.accuracy)),
        row('Chuỗi dài nhất', String(v.maxCombo)),
        row('Hoàn hảo', String(v.counts.perfect), 'perfect'),
        row('Tốt', String(v.counts.good), 'good'),
        row('Trượt', String(v.counts.miss), 'miss'),
      );
      const actions = document.createElement('div');
      actions.className = 'dz-res-actions';
      const retry = button('Chơi lại', 'primary', a.retry);
      actions.append(retry);
      if (v.next) actions.append(button(`Màn kế: ${v.next}`, '', a.next));
      actions.append(button('Thoát', '', a.quit));
      card.replaceChildren(head, msg, stats, actions);
      back.classList.remove('hidden');
      retry.focus();
    },
    hide() {
      back.classList.add('hidden');
      card.replaceChildren();
    },
    isOpen: () => !back.classList.contains('hidden'),
  };
}
