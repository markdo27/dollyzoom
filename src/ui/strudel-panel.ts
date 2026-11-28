// The Strudel box in the Music tab: a starter pattern picker, the code, and the Render button.
// The code is kept on this device so it is still there next time.
import { DEFAULT_STRUDEL_PRESET, STRUDEL_PRESETS, presetById } from '../audio/strudel-presets';
import { STRUDEL_BARS } from '../audio/strudel-loop';

/** Where the app's source is offered, as Strudel's AGPL licence asks. */
export const SOURCE_URL = 'https://github.com/markdo27/dollyzoom';

const STORE_KEY = 'dollyzoom.strudel';
/** The picker shows this while the code differs from every preset. */
const EDITED = 'edited';

interface Saved {
  readonly preset: string;
  readonly code: string;
}

export interface StrudelPanel {
  code(): string;
  setInfo(text: string, isError?: boolean): void;
  setBusy(busy: boolean): void;
}

function load(storage: Storage | null): Saved {
  const fallback = { preset: DEFAULT_STRUDEL_PRESET.id, code: DEFAULT_STRUDEL_PRESET.code };
  if (!storage) return fallback;
  try {
    const raw = JSON.parse(storage.getItem(STORE_KEY) ?? 'null') as Partial<Saved> | null;
    if (!raw || typeof raw.code !== 'string' || typeof raw.preset !== 'string') return fallback;
    return { preset: raw.preset, code: raw.code };
  } catch {
    return fallback;
  }
}

function save(storage: Storage | null, saved: Saved): void {
  try {
    storage?.setItem(STORE_KEY, JSON.stringify(saved));
  } catch {
    // Full or blocked storage only loses the code for next time; the render still works.
  }
}

export function createStrudelPanel(storage: Storage | null, onRender: () => void): StrudelPanel {
  const $ = <T extends HTMLElement>(id: string): T => {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing #${id}`);
    return el as T;
  };
  const picker = $<HTMLSelectElement>('strudelPreset');
  const box = $<HTMLTextAreaElement>('strudelCode');
  const render = $<HTMLButtonElement>('strudelRender');
  const info = $('strudelInfo');
  $('strudelBars').textContent = String(STRUDEL_BARS);
  $<HTMLAnchorElement>('sourceLink').href = SOURCE_URL;

  const edited = document.createElement('option');
  edited.value = EDITED;
  edited.textContent = 'Your edit';
  picker.append(...STRUDEL_PRESETS.map((p) => new Option(p.name, p.id)), edited);

  const saved = load(storage);
  box.value = saved.code;
  const showPreset = (): void => {
    const match = STRUDEL_PRESETS.find((p) => p.code === box.value);
    picker.value = match ? match.id : EDITED;
    edited.hidden = Boolean(match);
  };
  showPreset();

  picker.addEventListener('change', () => {
    const preset = presetById(picker.value);
    if (!preset) return;
    box.value = preset.code;
    showPreset();
    save(storage, { preset: preset.id, code: preset.code });
    onRender();
  });
  box.addEventListener('input', () => {
    showPreset();
    save(storage, { preset: picker.value, code: box.value });
  });
  box.addEventListener('keydown', (e) => {
    // Ctrl+Enter renders, as in the Strudel REPL.
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      onRender();
    }
  });
  render.addEventListener('click', onRender);

  return {
    code: () => box.value,
    setInfo(text, isError = false) {
      info.textContent = text;
      info.classList.toggle('error', isError);
    },
    setBusy(busy) {
      render.disabled = busy;
      render.textContent = busy ? 'Rendering...' : 'Render and play';
    },
  };
}
