// The Post Process tab: a folded section with presets, then grouped sliders for light, colour, film texture and the
// optional ink bleed and Comic Print looks. Built from POST_RANGES so a new setting only needs a label here.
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

type GroupId = 'light' | 'colour' | 'texture' | 'ink' | 'comic';

interface Group {
  readonly id: GroupId;
  readonly title: string;
  readonly keys: readonly PostNumericKey[];
}

const LABELS: Readonly<Record<PostNumericKey, string>> = {
  cine: 'Cinematic light',
  bloom: 'Bloom (glow around lights)',
  fog: 'Fog and light shafts',
  exposure: 'Exposure',
  contrast: 'Contrast',
  saturation: 'Saturation (colour palettes)',
  toneAmount: 'Tint strength',
  grain: 'Film grain',
  grainSize: 'Grain size',
  texture: 'Paper and emulsion texture',
  scratches: 'Film scratches',
  flicker: 'Projector flicker',
  vignette: 'Vignette',
  aberration: 'Lens colour fringing',
  trails: 'Motion trails',
  ink: 'Ink bleed',
  inkSpread: 'Ink spread',
  comic: 'Comic Print',
  comicDot: 'Halftone dot size',
};

const GROUPS: readonly Group[] = [
  { id: 'light', title: 'Light and atmosphere', keys: ['cine', 'bloom', 'fog', 'exposure', 'contrast'] },
  { id: 'colour', title: 'Colour', keys: ['saturation', 'toneAmount'] },
  { id: 'texture', title: 'Grain and texture', keys: ['grain', 'grainSize', 'texture', 'scratches', 'flicker', 'vignette', 'aberration', 'trails'] },
  { id: 'ink', title: 'Ink bleed (optional)', keys: ['ink', 'inkSpread'] },
  { id: 'comic', title: 'Comic Print (optional)', keys: ['comic', 'comicDot'] },
];

const HINTS: Readonly<Partial<Record<GroupId, string>>> = {
  light: 'Cinematic light adds pools under the lamps, a spot and backlight on the dancer, depth haze, lamp streaks and a film tone curve. 0% is the original flat look.',
  ink: 'The frame printed as ink soaking into paper, with a slight hand-drawn wobble. 0% is off.',
  comic: 'Halftone dots, flat colour bands, bold ink outlines and hatched shadows on paper. 0% is off.',
};

const format = (key: PostNumericKey, v: number): string => {
  if (key === 'exposure') return `${v > 0 ? '+' : ''}${v.toFixed(2)} EV`;
  if (key === 'grainSize' || key === 'comicDot') return `${v.toFixed(1)} px`;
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
  preset.setAttribute('aria-label', 'Post process presets');
  preset.append(new Option('Pick a preset...', ''), ...POST_PRESETS.map((p) => new Option(p.name, p.id)));
  preset.addEventListener('change', () => {
    if (!preset.value) return;
    onChange(applyPreset(preset.value));
    preset.value = '';
  });
  const reset = el('button', '', 'Reset');
  reset.type = 'button';
  reset.addEventListener('click', () => onChange(applyPreset('default')));
  presetRow.append(preset, reset);
  // The sliders sit folded away: the Look buttons above cover most needs.
  const more = el('details', 'more');
  more.append(el('summary', '', 'Fine-tune the film grade'));
  root.append(more);
  more.append(presetRow);
  controls.push(preset, reset);

  const colourWrap = el('label', 'check');
  const colour = el('input');
  colour.type = 'checkbox';
  colour.addEventListener('change', () => emit({ colour: colour.checked }));
  colourWrap.append(colour, document.createTextNode(' Grade the colour palettes too (not only noir)'));
  controls.push(colour);

  const twosWrap = el('label', 'check');
  const twos = el('input');
  twos.type = 'checkbox';
  twos.addEventListener('change', () => emit({ comicTwos: twos.checked }));
  twosWrap.append(twos, document.createTextNode(' Animate on twos (hold every other frame)'));
  controls.push(twos);

  const toneWrap = el('label', 'field', 'Split tone');
  const tone = el('select');
  tone.append(...TONE_IDS.map((id) => new Option(TONE_NAMES[id], id)));
  tone.addEventListener('change', () => emit({ tone: tone.value as ToneId }));
  toneWrap.append(tone);
  controls.push(tone);

  for (const group of GROUPS) {
    const box = el('div', 'post-group');
    box.append(el('h3', 'post-title', group.title));
    if (group.id === 'colour') box.append(colourWrap, toneWrap);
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
    if (group.id === 'comic') box.append(twosWrap);
    const hint = HINTS[group.id];
    if (hint) box.append(el('p', 'hint', hint));
    more.append(box);
  }

  const sync = (post: PostSettings): void => {
    current = post;
    colour.checked = post.colour;
    twos.checked = post.comicTwos;
    tone.value = post.tone;
    for (const [key, { input, out }] of sliders) {
      input.value = String(post[key]);
      out.value = format(key, post[key]);
    }
    const inkOn = post.ink > 0;
    sliders.get('inkSpread')?.input.closest('label')?.classList.toggle('dim', !inkOn);
    const comicOn = post.comic > 0;
    sliders.get('comicDot')?.input.closest('label')?.classList.toggle('dim', !comicOn);
    // .dim only styles .field rows, so the checkbox row fades inline.
    twosWrap.style.opacity = comicOn ? '' : '0.45';
  };

  return {
    sync,
    setDisabled(disabled) {
      for (const c of controls) c.disabled = disabled;
    },
  };
}
