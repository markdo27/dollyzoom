// Song position strip under the picture: one segment per section of the built-in song, a playhead,
// and the name of the section that is playing. Clicking a segment jumps to the start of that section.
import type { TrackSection } from './audio/tracks';

export interface SongSegment {
  readonly name: string;
  readonly start: number;
  /** Left edge and width as shares (0..1) of the whole song. */
  readonly left: number;
  readonly width: number;
}

/** Lays the sections out along the strip. Sections with no length, or a song with none, give no segments. */
export function songSegments(sections: readonly TrackSection[], beats: number): SongSegment[] {
  if (!(beats > 0)) return [];
  return sections
    .filter((s) => s.end > s.start)
    .map((s) => ({ name: s.name, start: s.start, left: s.start / beats, width: (s.end - s.start) / beats }));
}

/** Playhead as a share (0..1) of the song, wrapped round the loop. */
export function songProgress(beat: number, beats: number): number {
  if (!(beats > 0) || !Number.isFinite(beat)) return 0;
  return (((beat % beats) + beats) % beats) / beats;
}

export interface SongBar {
  /** Shows the strip for a song; rebuilds the segments only when the song changes. */
  show(key: string, sections: readonly TrackSection[], beats: number): void;
  /** Moves the playhead and marks the section under it. */
  update(beat: number, index: number, label: string): void;
  hide(): void;
}

export function createSongBar(root: HTMLElement, onSeek: (beat: number) => void): SongBar {
  const track = root.querySelector<HTMLElement>('.songbar-track');
  const head = root.querySelector<HTMLElement>('.songbar-head');
  const label = root.querySelector<HTMLElement>('.songbar-label');
  if (!track || !head || !label) throw new Error('Song bar markup is missing.');

  let key = '';
  let total = 0;
  let parts: HTMLButtonElement[] = [];
  let active = -1;
  let text = '';

  return {
    show(nextKey, sections, beats) {
      root.classList.remove('hidden');
      if (nextKey === key) return;
      key = nextKey;
      total = beats;
      active = -1;
      parts = songSegments(sections, beats).map((seg) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'songbar-seg';
        b.style.left = `${seg.left * 100}%`;
        b.style.width = `${seg.width * 100}%`;
        b.title = `Jump to ${seg.name}`;
        b.setAttribute('aria-label', `Jump to ${seg.name}`);
        b.addEventListener('click', () => onSeek(seg.start));
        return b;
      });
      track.replaceChildren(...parts, head);
    },
    update(beat, index, nextLabel) {
      head.style.left = `${songProgress(beat, total) * 100}%`;
      if (index !== active) {
        parts[active]?.classList.remove('on');
        parts[active]?.removeAttribute('aria-current');
        parts[index]?.classList.add('on');
        parts[index]?.setAttribute('aria-current', 'true');
        active = index;
      }
      if (nextLabel !== text) {
        text = nextLabel;
        label.textContent = nextLabel;
      }
    },
    hide() {
      root.classList.add('hidden');
    },
  };
}
