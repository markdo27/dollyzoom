// Records the canvas (plus the music, when there is any) with MediaRecorder.

export interface RecordResult {
  readonly blob: Blob;
  /** File extension matching the container, without the dot. */
  readonly ext: 'webm' | 'mp4';
}

export interface Recording {
  stop(): Promise<RecordResult>;
}

const VIDEO_ONLY = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
const WITH_AUDIO = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];

export function pickMimeType(isSupported: (t: string) => boolean, withAudio = false): string | null {
  return (withAudio ? WITH_AUDIO : VIDEO_ONLY).find((t) => isSupported(t)) ?? null;
}

export function startRecording(canvas: HTMLCanvasElement, fps: number, audio: MediaStream | null = null): Recording {
  if (typeof MediaRecorder === 'undefined') throw new Error('Trình duyệt này không ghi video được (thiếu MediaRecorder).');
  const audioTracks = audio?.getAudioTracks() ?? [];
  const mimeType = pickMimeType((t) => MediaRecorder.isTypeSupported(t), audioTracks.length > 0);
  if (!mimeType) throw new Error('Trình duyệt này không hỗ trợ ghi video.');
  const video = canvas.captureStream(fps);
  const stream = new MediaStream([...video.getVideoTracks(), ...audioTracks]);
  // Only the canvas track belongs to us; the audio track keeps feeding the speakers.
  const release = (): void => video.getTracks().forEach((t) => t.stop());
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 12_000_000, audioBitsPerSecond: 192_000 });
  } catch (err) {
    release();
    throw err instanceof Error ? err : new Error('Không khởi động được bộ ghi video.');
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
          if (failed) reject(new Error('Ghi video bị lỗi giữa chừng.'));
          else if (blob.size === 0) reject(new Error('Video ghi ra bị rỗng. Đợi cảnh chạy vài giây rồi ghi lại.'));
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
