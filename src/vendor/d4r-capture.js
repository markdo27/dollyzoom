// GENERATED from dead4rat-v3/ui-kit/d4r-capture.js (d2d912d6) - DO NOT EDIT BY HAND
/* DEAD4RAT Shared Capture (ui-kit/d4r-capture.js)
 * Unified MP4-first video recording and PNG snapshots across 001 Terminal Decay, 002 The Eye and 003 Dollyzoom.
 * Automatically captures the active FAULT overlay canvas (via D4RFault.activeCanvas) whenever FAULT is switched on,
 * and uses a fixed-size staging canvas when requested so UI resizes, frame freezes or mid-clip FAULT toggles never
 * break the encoder.
 */
(function (root) {
  'use strict';
  if (!root || root.D4RCapture) return;

  // MP4 (H.264, AAC) first: plays and uploads everywhere (Instagram, TikTok, iPhone) without converting.
  // Chrome 126+, Edge and Safari record it; Firefox falls back to WebM.
  const VIDEO_ONLY = Object.freeze([
    'video/mp4;codecs=avc1.640028',
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ]);
  const WITH_AUDIO = Object.freeze([
    'video/mp4;codecs=avc1.640028,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ]);

  function pickMimeType(isSupported, withAudio) {
    const list = withAudio ? WITH_AUDIO : VIDEO_ONLY;
    for (let i = 0; i < list.length; i++) {
      if (isSupported(list[i])) return list[i];
    }
    return null;
  }

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function resolveActiveCanvas(base, getSource, includeFault) {
    if (typeof getSource === 'function') {
      const custom = getSource();
      if (custom && custom.width > 0 && custom.height > 0) return custom;
    }
    if (includeFault !== false && root.D4RFault && typeof root.D4RFault.activeCanvas === 'function') {
      const faultCanvas = root.D4RFault.activeCanvas(base);
      if (faultCanvas && faultCanvas.width > 0 && faultCanvas.height > 0) return faultCanvas;
    }
    return base;
  }

  function paintContain(src, target, ctx) {
    if (!src || src.width <= 0 || src.height <= 0 || target.width <= 0 || target.height <= 0) return;
    if (src.width === target.width && src.height === target.height) {
      ctx.drawImage(src, 0, 0);
      return;
    }
    const scale = Math.min(target.width / src.width, target.height / src.height);
    const w = src.width * scale;
    const h = src.height * scale;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.drawImage(src, (target.width - w) / 2, (target.height - h) / 2, w, h);
  }

  function snapshotCanvas(opts) {
    const o = opts || {};
    const active = resolveActiveCanvas(o.source, o.getSource, o.includeFault);
    if (!active || active.width <= 0 || active.height <= 0) {
      return Promise.resolve(null);
    }
    const targetW = o.width && o.width > 0 ? Math.round(o.width) : active.width;
    const targetH = o.height && o.height > 0 ? Math.round(o.height) : active.height;
    const needsCompose = targetW !== active.width || targetH !== active.height || typeof o.drawOverlay === 'function';
    let out = active;
    if (needsCompose) {
      out = document.createElement('canvas');
      out.width = targetW;
      out.height = targetH;
      const ctx = out.getContext('2d', { alpha: false });
      if (ctx) {
        ctx.imageSmoothingQuality = 'high';
        paintContain(active, out, ctx);
        if (typeof o.drawOverlay === 'function') o.drawOverlay(ctx, targetW, targetH);
      }
    }
    return new Promise((resolve) => {
      out.toBlob((blob) => {
        if (!blob) { resolve(null); return; }
        if (o.filename) downloadBlob(blob, o.filename);
        resolve({ blob, width: targetW, height: targetH, usedFault: active !== o.source });
      }, 'image/png');
    });
  }

  function startRecording(opts) {
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('This browser cannot record video (no MediaRecorder).');
    }
    const o = opts || {};
    const base = o.source;
    const initial = resolveActiveCanvas(base, o.getSource, o.includeFault);
    if (!initial || initial.width <= 0 || initial.height <= 0) {
      throw new Error('The stage is not ready to record yet. Try again in a moment.');
    }
    const fps = o.fps || 30;
    const audioTracks = (o.audio && typeof o.audio.getAudioTracks === 'function') ? o.audio.getAudioTracks() : [];
    const mimeType = pickMimeType((t) => MediaRecorder.isTypeSupported(t), audioTracks.length > 0);
    if (!mimeType) {
      throw new Error('This browser does not support video recording.');
    }

    // Use a fixed-size 2D staging canvas whenever requested, when overlays exist, or when FAULT can toggle/run.
    const useStaging = o.stableCanvas !== false || typeof o.drawOverlay === 'function' || o.includeFault !== false;
    let stage = null;
    let stageCtx = null;
    let rafId = 0;
    let lastPaint = -Infinity;
    let videoStream = null;
    let stopped = false;

    if (useStaging) {
      stage = document.createElement('canvas');
      // Even dimensions keep H.264/MP4 encoders happy on every GPU driver.
      const baseW = o.width && o.width > 0 ? o.width : base.width;
      const baseH = o.height && o.height > 0 ? o.height : base.height;
      stage.width = Math.max(2, Math.round(baseW / 2) * 2);
      stage.height = Math.max(2, Math.round(baseH / 2) * 2);
      stageCtx = stage.getContext('2d', { alpha: false });
      if (!stageCtx) throw new Error('The recording canvas is unavailable. Try saving a PNG.');
      stageCtx.imageSmoothingQuality = 'high';
    }

    const paintFrame = (overrideSource) => {
      if (!stage || !stageCtx) return;
      const src = overrideSource || resolveActiveCanvas(base, o.getSource, o.includeFault);
      if (src && src.width > 0 && src.height > 0) {
        paintContain(src, stage, stageCtx);
      }
      if (typeof o.drawOverlay === 'function') {
        o.drawOverlay(stageCtx, stage.width, stage.height);
      }
    };

    if (stage) paintFrame();

    videoStream = (stage || initial).captureStream(fps);
    const stream = new MediaStream([...videoStream.getVideoTracks(), ...audioTracks]);
    // Only stop the canvas video tracks; audio tracks belong to the caller's audio graph.
    const release = () => {
      stopped = true;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      videoStream.getTracks().forEach((t) => t.stop());
    };

    let recorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: o.videoBitsPerSecond || 10_000_000,
        audioBitsPerSecond: o.audioBitsPerSecond || 192_000,
      });
    } catch (err) {
      release();
      throw err instanceof Error ? err : new Error('Could not start the video recorder.');
    }

    const pushFrame = (overrideSource) => {
      if (stopped || !stage) return;
      paintFrame(overrideSource);
      const track = videoStream.getVideoTracks()[0];
      if (track && typeof track.requestFrame === 'function') track.requestFrame();
    };

    if (stage && o.autoPump !== false) {
      const intervalMs = 1000 / Math.max(1, fps);
      const loop = (now) => {
        if (stopped) return;
        rafId = requestAnimationFrame(loop);
        if (now - lastPaint >= intervalMs - 1) {
          lastPaint = now;
          pushFrame();
        }
      };
      rafId = requestAnimationFrame(loop);
    }

    const type = mimeType.split(';')[0];
    const ext = type === 'video/mp4' ? 'mp4' : 'webm';
    const chunks = [];
    let failed = false;
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onerror = () => {
      failed = true;
      if (typeof o.onError === 'function') o.onError(new Error('Video recording failed.'));
    };
    try {
      recorder.start(o.sliceMs || 250);
    } catch (err) {
      release();
      throw err instanceof Error ? err : new Error('Could not start the video recorder.');
    }

    return Object.freeze({
      pushFrame,
      get mimeType() { return mimeType; },
      get ext() { return ext; },
      stop: () => new Promise((resolve, reject) => {
        if (stage) pushFrame();
        const finish = () => {
          release();
          const blob = new Blob(chunks, { type });
          if (failed) reject(new Error('Recording failed part way through.'));
          else if (blob.size === 0) reject(new Error('The recording came out empty. Record a moment longer, or save a PNG.'));
          else resolve({ blob, ext, mimeType });
        };
        if (recorder.state === 'inactive') {
          finish();
          return;
        }
        recorder.onstop = finish;
        recorder.stop();
      }),
      cancel: () => {
        recorder.onstop = null;
        recorder.onerror = null;
        if (recorder.state !== 'inactive') {
          try { recorder.stop(); } catch { /* ignore */ }
        }
        release();
      },
    });
  }

  root.D4RCapture = Object.freeze({
    pickMimeType,
    downloadBlob,
    resolveActiveCanvas,
    snapshotCanvas,
    startRecording,
    version: '1.0.0',
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);
