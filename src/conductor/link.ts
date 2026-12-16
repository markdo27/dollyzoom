// Each performance gets its own channel. No network or persistent frame storage.
export function createLink() {
  const id = crypto.getRandomValues(new Uint32Array(4)).join('-');
  const bus = typeof BroadcastChannel === 'function' ? new BroadcastChannel('d4r-' + id) : null;
  // Keep independent histories so either feed can be delayed on any screen.
  function history() {
    const frames: { beat: number; canvas: HTMLCanvasElement }[] = [];
    let head = -1,
      last = -Infinity;
    return {
      live: () => performance.now() - last < 1200,
      push(beat: number, data: ImageData) {
        const now = performance.now();
        if (head >= 0 && (beat < frames[head].beat || now - last > 1200)) frames.length = 0;
        if (!frames.length) head = 0;
        else if (beat !== frames[head].beat) head = (head + 1) % 32;
        const slot = (frames[head] ??= {
          beat,
          canvas: Object.assign(document.createElement('canvas'), { width: 384, height: 216 }),
        });
        slot.beat = beat;
        slot.canvas.getContext('2d')!.putImageData(data, 0, 0);
        last = now;
      },
      at(target: number) {
        let best = frames[head];
        for (const frame of frames)
          if (Math.abs(target - frame.beat) < Math.abs(target - best.beat)) best = frame;
        return best.canvas;
      },
    };
  }
  const eye = history(),
    decay = history();
  let last = -Infinity,
    blink = false,
    beat = 0;
  if (bus)
    bus.onmessage = ({ data }) => {
      if (!(data?.frame instanceof ImageData) || data.frame.width !== 384 || data.frame.height !== 216)
        return;
      if (data.kind === 'eye') {
        eye.push(beat, data.frame);
        blink ||= data.blink === true;
      } else if (data.kind === 'decay') decay.push(beat, data.frame);
    };
  return {
    id,
    get eyeLive() {
      return eye.live();
    },
    get decayLive() {
      return decay.live();
    },
    eyeAt: eye.at,
    decayAt: decay.at,
    tick(b: number, bpm: number) {
      beat = b;
      const now = performance.now();
      if (now - last > 65) {
        bus?.postMessage({ kind: 'clock', beat, bpm });
        last = now;
      }
      const event = blink;
      blink = false;
      return event;
    },
    close() {
      bus?.close();
    },
  };
}
