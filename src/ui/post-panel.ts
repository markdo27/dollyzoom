// The Hậu kỳ (Post Process) tab: presets, then grouped sliders for light, colour, film texture
// and the optional ink bleed. Built from POST_RANGES so a new setting only needs a label here.
import {
  POST_PRESETS,
  POST_RANGES,
  TONE_IDS,
  TONE_NAMES,
  applyPreset,
  sanitizePost,
  type PostNumericKey,
  type PostSettings,
  type ToneId,
} from '../post-settings';

export interface PostPanel {
  sync(post: PostSettings): void;
  setDisabled(disabled: boolean): void;
}

interface Group {
  readonly title: string;
  readonly keys: readonly PostNumericKey[];
}

const LABELS: Readonly<Record<PostNumericKey, string>> = {
  bloom: 'Bloom (hào quang đèn)',
  fog: 'Sương mù và tia sáng',
  exposure: 'Phơi sáng',
  contrast: 'Tương phản',
  saturation: 'Độ bão hoà (bảng màu)',
  toneAmount: 'Độ nhuộm màu',
  grain: 'Hạt phim (grain)',
  grainSize: 'Cỡ hạt',
  texture: 'Vân giấy, nhũ tương',
  scratches: 'Vết xước phim',
  flicker: 'Chập chờn đèn chiếu',
  vignette: 'Tối góc (vignette)',
  aberration: 'Viền màu ống kính',
  trails: 'Vệt chuyển động',
  ink: 'Mực loang (ink bleed)',
  inkSpread: 'Độ loang của mực',
};

const GROUPS: readonly Group[] = [
  { title: 'Ánh sáng và không khí', keys: ['bloom', 'fog', 'exposure', 'contrast'] },
  { title: 'Màu', keys: ['saturation', 'toneAmount'] },
  { title: 'Hạt và chất liệu', keys: ['grain', 'grainSize', 'texture', 'scratches', 'flicker', 'vignette', 'aberration', 'trails'] },
  { title: 'Mực loang (tuỳ chọn)', keys: ['ink', 'inkSpread'] },
];

const format = (key: PostNumericKey, v: number): string => {
  if (key === 'exposure') return `${v > 0 ? '+' : ''}${v.toFixed(2)} EV`;
  if (key === 'grainSize') return `${v.toFixed(1)} px`;
  if (key === 'trails') return `${Math.round(v * 100)}%`;
  return `${Math.round(v * 100)}%`;
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};

export function createPostPanel(root: HTMLElement, onChange: (next: PostSettings) => void): PostPanel {
  let current: PostSettings = sanitizePost(null);
  const sliders = new Map<PostNumericKey, { input: HTMLInputElement; out: HTMLOutputElement }>();
  const controls: (HTMLInputElement | HTMLSelectElement | HTMLButtonElement)[] = [];
  const emit = (patch: Partial<PostSettings>): void => onChange(sanitizePost({ ...current, ...patch }));

  // Presets first: most people pick a look, then nudge it.
  const presetRow = el('div', 'post-presets');
  const preset = el('select');
  preset.setAttribute('aria-label', 'Kiểu hậu kỳ có sẵn');
  preset.append(new Option('Chọn kiểu có sẵn...', ''), ...POST_PRESETS.map((p) => new Option(p.name, p.id)));
  preset.addEventListener('change', () => {
    if (!preset.value) return;
    onChange(applyPreset(preset.value));
    preset.value = '';
  });
  const reset = el('button', '', 'Đặt lại');
  reset.type = 'button';
  reset.addEventListener('click', () => onChange(applyPreset('default')));
  presetRow.append(preset, reset);
  root.append(presetRow);
  controls.push(preset, reset);

  const colourWrap = el('label', 'check');
  const colour = el('input');
  colour.type = 'checkbox';
  colour.addEventListener('change', () => emit({ colour: colour.checked }));
  colourWrap.append(colour, document.createTextNode(' Áp hậu kỳ cho cả bảng màu thường (không chỉ noir)'));
  controls.push(colour);

  const toneWrap = el('label', 'field', 'Nhuộm hai tông');
  const tone = el('select');
  tone.append(...TONE_IDS.map((id) => new Option(TONE_NAMES[id], id)));
  tone.addEventListener('change', () => emit({ tone: tone.value as ToneId }));
  toneWrap.append(tone);
  controls.push(tone);

  for (const group of GROUPS) {
    const box = el('div', 'post-group');
    box.append(el('h3', 'post-title', group.title));
    if (group.title === 'Màu') box.append(colourWrap, toneWrap);
    for (const key of group.keys) {
      const { min, max, step } = POST_RANGES[key];
      const label = el('label', 'field', LABELS[key]);
      const out = el('output');
      const input = el('input');
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.addEventListener('input', () => {
        const v = Number(input.value);
        out.value = format(key, v);
        emit({ [key]: v } as Partial<PostSettings>);
      });
      label.append(out, input);
      box.append(label);
      sliders.set(key, { input, out });
      controls.push(input);
    }
    if (group.keys.includes('ink')) {
      box.append(el('p', 'hint', 'Ảnh in như mực thấm vào giấy, viền rung nhẹ như vẽ tay. Để 0% là tắt.'));
    }
    root.append(box);
  }

  const sync = (post: PostSettings): void => {
    current = post;
    colour.checked = post.colour;
    tone.value = post.tone;
    for (const [key, { input, out }] of sliders) {
      input.value = String(post[key]);
      out.value = format(key, post[key]);
    }
    const inkOn = post.ink > 0;
    sliders.get('inkSpread')?.input.closest('label')?.classList.toggle('dim', !inkOn);
  };

  return {
    sync,
    setDisabled(disabled) {
      for (const c of controls) c.disabled = disabled;
    },
  };
}
