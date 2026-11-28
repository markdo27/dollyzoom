// Tabbed control panel: each fieldset names its tab with data-tab, the tab rail shows one group at
// a time and the inspector header names it. The open tab is remembered between visits.
const TAB_KEY = 'dollyzoom.tab';

const NEXT_KEYS = new Set(['ArrowDown', 'ArrowRight']);
const PREV_KEYS = new Set(['ArrowUp', 'ArrowLeft']);
/** Tabs that were folded into another one: a remembered old tab opens its new home. */
const MOVED_TABS: Readonly<Record<string, string>> = { motion: 'camera' };

export function initTabs(panel: HTMLElement, onChange?: (tab: string) => void): void {
  const buttons = [...panel.querySelectorAll<HTMLButtonElement>('.tabs [data-tab]')];
  const groups = [...panel.querySelectorAll<HTMLElement>('fieldset[data-tab]')];
  if (buttons.length === 0) return;
  const ids = buttons.map((b) => b.dataset.tab ?? '');
  const title = panel.querySelector<HTMLElement>('#inspTitle');
  const desc = panel.querySelector<HTMLElement>('#inspDesc');
  const body = panel.querySelector<HTMLElement>('.insp-body');

  const show = (tab: string): void => {
    for (const b of buttons) {
      const on = b.dataset.tab === tab;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on) {
        if (title) title.textContent = b.dataset.title ?? b.textContent?.trim() ?? '';
        if (desc) desc.textContent = b.dataset.desc ?? '';
      }
    }
    for (const g of groups) g.classList.toggle('tab-off', g.dataset.tab !== tab);
    try {
      localStorage.setItem(TAB_KEY, tab);
    } catch {
      // Private mode: the tab just is not remembered.
    }
    onChange?.(tab);
  };

  /** After a tab switch, start the new group from its top. */
  const reveal = (): void => {
    const stage = document.querySelector('.stage');
    const phone = stage !== null && getComputedStyle(stage).position === 'sticky';
    if (!phone) {
      body?.scrollTo({ top: 0 });
      return;
    }
    // On phones the page scrolls under the sticky picture: land the inspector header just below it.
    const head = panel.querySelector('.insp-head') ?? panel;
    const gap = head.getBoundingClientRect().top - stage.getBoundingClientRect().bottom;
    if (gap < 0) window.scrollBy({ top: gap });
  };

  buttons.forEach((b, i) => {
    b.addEventListener('click', () => {
      show(ids[i]);
      reveal();
    });
    b.addEventListener('keydown', (e) => {
      const step = NEXT_KEYS.has(e.key) ? 1 : PREV_KEYS.has(e.key) ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const next = buttons[(i + step + buttons.length) % buttons.length];
      next.focus();
      show(next.dataset.tab ?? ids[0]);
    });
  });

  let saved: string | null = null;
  try {
    saved = localStorage.getItem(TAB_KEY);
    if (saved && saved in MOVED_TABS) saved = MOVED_TABS[saved];
  } catch {
    saved = null;
  }
  show(saved && ids.includes(saved) ? saved : ids[0]);
}
