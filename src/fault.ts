// Shared DEAD4RAT FAULT layer (MIT, JAS.BLACK), synced from dead4rat-v3/ui-kit/fault. Plain scripts that set
// window.FaultEngine and window.D4RFault; the engine must load first.
import './vendor/fault/fault-engine.js';
import './vendor/fault/d4r-fault.js';
import './vendor/fault/d4r-fault.css';

type FaultCapture = () => void;

/**
 * Puts the FAULT button and look menu in the Suite Topbar, before Rec. Off until the user turns it on.
 * The scene canvas drops its drawing buffer after each frame, so the frame loop must call the returned
 * function right after it renders (FAULT caps itself at 30 fps and skips the rest).
 */
export function mountFault(canvas: HTMLCanvasElement): FaultCapture {
  if (!window.D4RFault) return () => {};
  const fault = window.D4RFault.mount({ source: canvas, actions: '#d4rShell .d4r-actions', before: '.is-rec-btn' });
  return () => fault.capture();
}
