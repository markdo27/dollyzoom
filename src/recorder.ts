// Records the canvas (plus the music, when there is any) with MediaRecorder.

export interface RecordResult {
  readonly blob: Blob;
  /** File extension matching the container, without the dot. */
  readonly ext: 'webm' | 'mp4';
}

export interface Recording {
  stop(): Promise<RecordResult>;
}

// MP4 (H.264, AAC) first: it plays and uploads everywhere (Instagram, TikTok, iPhone) without a
// conversion step. Chrome 126+, Edge and Safari record it; Firefox falls back to WebM.
const VIDEO_ONLY = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
const WITH_AUDIO = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function pickMimeType(isSupported: (t: string) => boolean, withAudio = false): string | null {
  return (withAudio ? WITH_AUDIO : VIDEO_ONLY).find((t) => isSupported(t)) ?? null;
}

export function startRecording(canvas: HTMLCanvasElement, fps: number, audio: MediaStream | null = null): Recording {
  if (typeof MediaRecorder === 'undefined') throw new Error('This browser cannot record video (no MediaRecorder).');
  const audioTracks = audio?.getAudioTracks() ?? [];
  const mimeType = pickMimeType((t) => MediaRecorder.isTypeSupported(t), audioTracks.length > 0);
  if (!mimeType) throw new Error('This browser does not support video recording.');
  const video = canvas.captureStream(fps);
  const stream = new MediaStream([...video.getVideoTracks(), ...audioTracks]);
  // Only the canvas track belongs to us; the audio track keeps feeding the speakers.
  const release = (): void => video.getTracks().forEach((t) => t.stop());
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 12_000_000, audioBitsPerSecond: 192_000 });
  } catch (err) {
    release();
    throw err instanceof Error ? err : new Error('Could not start the video recorder.');
  }
  const type = mimeType.split(';')[0];
  const ext = type === 'video/mp4' ? 'mp4' : 'webm';
  const chunks: Blob[] = [];
  let failed = false;
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  recorder.onerror = () => {
    failed = true;
  };
  recorder.start(250);
  return {
    stop: () =>
      new Promise<RecordResult>((resolve, reject) => {
        const finish = (): void => {
          release();
          const blob = new Blob(chunks, { type });
          if (failed) reject(new Error('Recording failed part way through.'));
          else if (blob.size === 0) reject(new Error('The recording came out empty. Let the scene run a few seconds, then record again.'));
          else resolve({ blob, ext });
        };
        if (recorder.state === 'inactive') {
          finish();
          return;
        }
        recorder.onstop = finish;
        recorder.stop();
      }),
  };
}

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
