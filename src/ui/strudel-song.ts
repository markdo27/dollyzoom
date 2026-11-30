// Ties the Strudel box to the music engine: renders the pattern at the app's tempo, hands the
// song (or loop) to the engine and, when music is playing, carries on from the same beat.
import type { MusicEngine } from '../audio/engine';
import { renderStrudel } from '../audio/strudel';
import type { StrudelForm } from '../audio/strudel-form';
import { createStrudelPanel } from './strudel-panel';

/** A tempo change waits this long for more changes (a dragged slider) before it renders again. */
const RETEMPO_DELAY_MS = 450;

export interface StrudelSongHost {
  readonly music: MusicEngine;
  readonly storage: Storage | null;
  readonly bpm: () => number;
  /** True while Strudel is the chosen music; a render that finishes after a switch is dropped. */
  readonly chosen: () => boolean;
  /** Beat to carry on from when music is playing, or null when it is stopped. */
  readonly resumeBeat: () => number | null;
  readonly play: (beat: number) => Promise<void>;
  readonly status: (text: string, isError?: boolean) => void;
}

export interface StrudelSong {
  /** Renders the code and makes it the music. Resolves true once it is in the engine. */
  render(): Promise<boolean>;
  /** Renders again at the new tempo, after a short wait. */
  retempo(): void;
  /** True when the engine holds a render at the current tempo. */
  ready(): boolean;
  /** Song form of the render in the engine, or null when none is loaded. */
  form(): StrudelForm | null;
}

/** Seconds as m:ss. */
export function clock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** The line under the code box once a render has landed. */
export function renderInfo(events: number, form: StrudelForm, seconds: number, bpm: number): string {
  const n = form.sections.length;
  const shape = n > 1 ? `${n} sections, ${form.bars} bars` : `${form.bars} bars that loop`;
  return `${events} notes, ${shape} (${clock(seconds)}) at ${bpm} BPM.`;
}

export function createStrudelSong(host: StrudelSongHost): StrudelSong {
  let gen = 0;
  let loadedBpm: number | null = null;
  let loadedForm: StrudelForm | null = null;
  let timer = 0;
  /** The render in flight; asking again for the same code and tempo waits for it instead. */
  let pending: { readonly code: string; readonly bpm: number; readonly done: Promise<boolean> } | null = null;
  const panel = createStrudelPanel(host.storage, () => void song.render());

  async function renderNow(code: string, bpm: number): Promise<boolean> {
    const mine = ++gen;
    // Until this render lands, the engine may hold another song (a file picked in between).
    loadedBpm = null;
    loadedForm = null;
    panel.setBusy(true);
    panel.setInfo(`Rendering at ${bpm} BPM...`);
    try {
      const out = await renderStrudel(code, bpm);
      if (mine !== gen || !host.chosen()) return false;
      const beat = host.resumeBeat();
      host.music.useBuffer(out.buffer, 0);
      loadedBpm = bpm;
      loadedForm = out.form;
      if (beat !== null) await host.play(beat);
      const note = out.warning ? ` Some notes failed: ${out.warning}` : '';
      panel.setInfo(`${renderInfo(out.events, out.form, out.buffer.duration, bpm)}${note}`, note !== '');
      host.status(out.form.sections.length > 1 ? `Strudel song, ${out.form.bars} bars at ${bpm} BPM.` : `Strudel pattern at ${bpm} BPM.`);
      return true;
    } catch (err) {
      if (mine !== gen) return false;
      const text = err instanceof Error ? err.message : 'Could not render the pattern.';
      panel.setInfo(text, true);
      host.status(text, true);
      return false;
    } finally {
      if (mine === gen) panel.setBusy(false);
    }
  }

  const song: StrudelSong = {
    render() {
      window.clearTimeout(timer);
      const code = panel.code();
      const bpm = host.bpm();
      if (pending && pending.code === code && pending.bpm === bpm) return pending.done;
      const done = renderNow(code, bpm);
      const mine = { code, bpm, done };
      pending = mine;
      void done.finally(() => {
        if (pending === mine) pending = null;
      });
      return done;
    },
    retempo() {
      window.clearTimeout(timer);
      if (!host.chosen()) return;
      timer = window.setTimeout(() => void song.render(), RETEMPO_DELAY_MS);
    },
    ready: () => host.chosen() && loadedBpm === host.bpm() && host.music.kind() === 'file',
    form: () => (host.chosen() && host.music.kind() === 'file' ? loadedForm : null),
  };
  return song;
}
