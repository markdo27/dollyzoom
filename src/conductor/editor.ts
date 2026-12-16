import {
  sources,
  targets,
  wire,
  original,
  presets,
  compatible,
  decodeBank,
  type Source,
  type Target,
  type Patch,
} from './patch';
import './editor.css';

const KEY = 'd4r.conductor.bank.v1';
const colours: Record<Source, string> = {
  eye: '#a4dafa',
  decay: '#ff865f',
  blink: '#cec0ff',
  loop: '#c9ee82',
};
export function createEditor(root: HTMLElement, storage: Storage | null, reset: () => void) {
  root.innerHTML = `<div class="patch-head"><strong>Conductor</strong><span id="cCount"></span></div>
 <div class="patch-actions"><select aria-label="Load performance preset" id="cBank"></select><button id="cRecall" type="button">Recall</button></div>
 <div id="cBoard"><svg aria-hidden="true"></svg><div id="cOut"></div><div id="cIn"></div></div>
 <div id="cNote" role="status"></div>
 <div class="patch-actions"><input id="cName" aria-label="Preset name" maxlength="48" placeholder="Preset name" autocomplete="off"><button id="cSave" type="button">Save</button></div>
 <div class="patch-actions"><button type="button" id="cExport">Export</button><button type="button" id="cImport">Import</button><button type="button" id="cDelete">Delete</button></div>
 <input hidden type="file" accept=".json" id="cFile">`;
  const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const board = get('cBoard'),
    svg = board.querySelector('svg')!,
    note = get('cNote'),
    name = get<HTMLInputElement>('cName'),
    list = get<HTMLSelectElement>('cBank'),
    lag = get<HTMLInputElement>('cityLag'),
    arm = get<HTMLInputElement>('armEye');
  let patch = original,
    bank = new Map<string, Patch>(),
    selected: Source | null = null;
  const hint = 'Drag or tap a source, then a destination. Tap a wired input to unplug.';
  note.textContent = hint;
  try {
    bank = decodeBank(storage?.getItem(KEY) ?? '[]');
  } catch {
    note.textContent = 'Saved presets could not be read.';
  }
  const all = () => new Map([...presets, ...bank]);
  const populate = (key: string) => {
    list.replaceChildren(...[...all().keys()].map((k) => new Option(k, k)));
    list.value = key;
  };
  populate('Phố Nhìn Lại');
  const src = Object.keys(sources) as Source[],
    dest = Object.keys(targets) as Target[];
  const buttons = new Map<string, HTMLButtonElement>();
  for (const k of [...src, ...dest]) {
    const output = Object.hasOwn(sources, k);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.port = k;
    btn.textContent = output ? sources[k as Source] : targets[k as Target];
    if (output) btn.style.setProperty('--port', colours[k as Source]);
    get(output ? 'cOut' : 'cIn').append(btn);
    buttons.set(k, btn);
  }
  function draw(cursor?: { x: number; y: number }) {
    const box = board.getBoundingClientRect();
    if (!box.width) return;
    svg.replaceChildren();
    function socket(k: string, out: boolean) {
      const rect = buttons.get(k)!.getBoundingClientRect();
      return {
        x: (out ? rect.right - 10 : rect.left + 10) - box.left,
        y: rect.top + rect.height / 2 - box.top,
      };
    }
    function cable(s: Source, end: { x: number; y: number }) {
      const start = socket(s, true),
        d = Math.abs(end.x - start.x) * 0.58;
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute(
        'd',
        `M${start.x} ${start.y} C${start.x + d} ${start.y} ${end.x - d} ${end.y} ${end.x} ${end.y}`,
      );
      path.setAttribute('stroke', colours[s]);
      svg.append(path);
    }
    for (const t of dest) {
      const s = patch.routes[t];
      if (s) cable(s, socket(t, false));
    }
    if (cursor && selected) cable(selected, cursor);
  }
  function refresh() {
    const active = dest.filter((t) => patch.routes[t]).length;
    const saved = all().get(list.value);
    get('cCount').textContent =
      active +
      ' / 6' +
      (JSON.stringify(saved?.routes) !== JSON.stringify(patch.routes) || saved?.memory !== patch.memory
        ? ' · EDITED'
        : '');
    for (const s of src) buttons.get(s)!.setAttribute('aria-pressed', String(s === selected));
    for (const t of dest) {
      const btn = buttons.get(t)!,
        s = patch.routes[t];
      btn.style.setProperty('--port', s ? colours[s] : '#555');
      btn.dataset.dim = String(!!selected && !compatible(selected, t));
      btn.title = targets[t] + ' ← ' + (s ? sources[s] : 'Off');
      btn.setAttribute('aria-label', btn.title);
    }
    const canArm = patch.routes.cut === 'blink' || patch.routes.punch === 'blink';
    if (!canArm) arm.checked = false;
    arm.closest('label')!.hidden = !canArm;
    draw();
  }
  function load(key: string) {
    const next = all().get(key);
    if (!next) return;
    patch = next;
    selected = null;
    name.value = bank.has(key) ? key : '';
    lag.value = String(next.memory);
    get('lagValue').textContent = next.memory + ' beat';
    reset();
    arm.checked = false;
    refresh();
    note.textContent = hint;
  }
  list.onchange = () => load(list.value);
  get('cRecall').onclick = () => load(list.value);
  lag.addEventListener('input', () => {
    patch = { ...patch, memory: Number(lag.value) };
    refresh();
  });
  function apply(t: Target) {
    const next = wire(patch, selected, t);
    if (next === patch) {
      note.textContent = 'Use image sources for screens and triggers for Cut or Punch.';
      return;
    }
    patch = next;
    selected = null;
    reset();
    refresh();
    note.textContent = buttons.get(t)!.title;
  }
  for (const t of dest) buttons.get(t)!.onclick = () => apply(t);
  for (const s of src) {
    const btn = buttons.get(s)!;
    let suppress = false;
    btn.onclick = (e) => {
      if (suppress && e.detail) {
        suppress = false;
        return;
      }
      selected = selected === s ? null : s;
      refresh();
      note.textContent = selected ? sources[s] + ' → choose a destination' : hint;
    };
    let origin: { x: number; y: number; id: number } | null = null,
      dragging = false;
    btn.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary) return;
      suppress = false;
      origin = { x: e.clientX, y: e.clientY, id: e.pointerId };
      dragging = false;
      btn.setPointerCapture(e.pointerId);
    };
    btn.onpointermove = (e) => {
      if (
        !origin ||
        e.pointerId !== origin.id ||
        (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) < 5 && !dragging)
      )
        return;
      if (!dragging) {
        dragging = true;
        selected = s;
        refresh();
      }
      const r = board.getBoundingClientRect();
      draw({ x: e.clientX - r.left, y: e.clientY - r.top });
    };
    btn.onpointerup = (e) => {
      if (!origin || e.pointerId !== origin.id) return;
      origin = null;
      if (!dragging) return;
      dragging = false;
      suppress = true;
      const t = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-port]')?.dataset
        .port as Target;
      if (dest.includes(t)) {
        apply(t);
        draw();
      } else {
        selected = null;
        refresh();
      }
    };
    btn.onpointercancel = () => {
      origin = null;
      dragging = false;
      selected = null;
      refresh();
    };
  }
  board.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      selected = null;
      refresh();
      note.textContent = hint;
    }
  });
  new ResizeObserver(() => draw()).observe(board);
  function persist(next: Map<string, Patch>, key: string) {
    if (!storage) {
      note.textContent = 'Storage unavailable. Export to keep your work.';
      return;
    }
    try {
      storage.setItem(KEY, JSON.stringify([...next]));
    } catch {
      note.textContent = 'Could not save. Export a copy.';
      return;
    }
    bank = next;
    populate(key);
    load(key);
    note.textContent = 'Preset bank saved on this device.';
  }
  get('cSave').onclick = () => {
    const key = name.value.trim();
    if (!key || presets.has(key)) {
      note.textContent = 'Enter a new name. Factory presets are protected.';
      name.focus();
      return;
    }
    if (bank.has(key) && !confirm('Replace “' + key + '”?')) return;
    persist(new Map(bank).set(key, patch), key);
  };
  get('cDelete').onclick = () => {
    if (!bank.has(list.value)) {
      note.textContent = 'Factory presets are protected.';
      return;
    }
    if (!confirm('Delete “' + list.value + '”?')) return;
    const next = new Map(bank);
    next.delete(list.value);
    persist(next, 'Phố Nhìn Lại');
  };
  get('cExport').onclick = () => {
    const next = new Map(bank);
    let key = name.value.trim() || list.value + ' copy';
    if (presets.has(key)) key += ' copy';
    if (JSON.stringify(next.get(key)) !== JSON.stringify(patch)) {
      if (next.has(key)) key = key.slice(0, 32) + ' ' + Date.now();
      next.set(key.slice(0, 48), patch);
    }
    const a = document.createElement('a');
    a.download = 'dead4rat-presets.json';
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify([...next], null, 2)], { type: 'application/json' }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const file = get<HTMLInputElement>('cFile');
  get('cImport').onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    try {
      if (f.size > 1000000) throw Error();
      const incoming = decodeBank(await f.text());
      if (!incoming.size) throw Error();
      if (file.disabled) return;
      const next = new Map(bank);
      let first = '';
      for (const [k, p] of incoming) {
        let key = k,
          i = 2;
        while (next.has(key)) key = k.slice(0, 40) + ' ' + i++;
        next.set(key, p);
        first ||= key;
      }
      persist(next, first);
    } catch {
      note.textContent = 'Choose a valid Conductor preset file under 1 MB.';
    }
  };
  refresh();
  return () => patch;
}
