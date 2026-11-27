// Tabbed control panel: each fieldset names its tab with data-tab, the tab bar shows one group at
// a time. The open tab is remembered between visits.
const TAB_KEY = 'dollyzoom.tab';

export function initTabs(panel: HTMLElement, onChange?: (tab: string) => void): void {
  const buttons = [...panel.querySelectorAll<HTMLButtonElement>('.tabs [data-tab]')];
  const groups = [...panel.querySelectorAll<HTMLElement>('fieldset[data-tab]')];
  if (buttons.length === 0) return;
  const ids = buttons.map((b) => b.dataset.tab ?? '');

  const show = (tab: string): void => {
    for (const b of buttons) {
      const on = b.dataset.tab === tab;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    for (const g of groups) g.classList.toggle('tab-off', g.dataset.tab !== tab);
    try {
      localStorage.setItem(TAB_KEY, tab);
    } catch {
      // Private mode: the tab just is not remembered.
    }
    onChange?.(tab);
  };

  /** After a tab switch, bring the new group's top into view if the old one left us scrolled past it. */
  const reveal = (tab: string): void => {
    const first = groups.find((g) => g.dataset.tab === tab);
    if (!first) return;
    const stage = document.querySelector('.stage');
    // On phones the picture sticks to the top, so the group should land just under it.
    const stuck = stage && getComputedStyle(stage).position === 'sticky' ? stage.getBoundingClientRect().bottom : 0;
    const panelTop = Math.max(stuck, panel.getBoundingClientRect().top);
    const gap = first.getBoundingClientRect().top - panelTop - 8;
    if (gap >= 0) return;
    if (panel.scrollHeight > panel.clientHeight + 1) panel.scrollBy({ top: gap });
    else window.scrollBy({ top: gap });
  };

  buttons.forEach((b, i) => {
    b.addEventListener('click', () => {
      show(ids[i]);
      reveal(ids[i]);
    });
    b.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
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
  } catch {
    saved = null;
  }
  show(saved && ids.includes(saved) ? saved : ids[0]);
}
