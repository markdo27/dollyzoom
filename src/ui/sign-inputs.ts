// Four text boxes, one per sign slot. Every scene maps its signs onto these slots, so a name typed
// here shows up on that slot's neon, board, blade or marquee in whichever scene is open.
import { DEFAULT_SIGNS, SIGN_MAX_CHARS, SIGN_SLOTS, sanitizeSignText } from '../sign-text';

export interface SignInputs {
  sync(signs: readonly string[]): void;
  setDisabled(disabled: boolean): void;
}

const SLOT_NAMES = ['Sign 1 (red)', 'Sign 2 (yellow)', 'Sign 3 (accent)', 'Sign 4'];
/** Typing waits this long before the canvas text is redrawn and the settings saved. */
const TYPE_DELAY_MS = 160;

export function createSignInputs(root: HTMLElement, onChange: (signs: string[]) => void): SignInputs {
  const inputs: HTMLInputElement[] = [];
  let timer = 0;
  const emit = (): void => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => onChange(inputs.map((i, k) => sanitizeSignText(i.value, DEFAULT_SIGNS[k]))), TYPE_DELAY_MS);
  };
  for (let k = 0; k < SIGN_SLOTS; k++) {
    const label = document.createElement('label');
    label.className = 'field';
    label.textContent = SLOT_NAMES[k] ?? `Sign ${k + 1}`;
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = SIGN_MAX_CHARS * 2;
    input.placeholder = 'Leave empty to switch the sign off';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.addEventListener('input', emit);
    label.append(input);
    root.append(label);
    inputs.push(input);
  }
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'wide';
  reset.textContent = 'Default names';
  reset.addEventListener('click', () => {
    window.clearTimeout(timer);
    onChange([...DEFAULT_SIGNS]);
  });
  root.append(reset);

  return {
    sync(signs) {
      inputs.forEach((input, k) => {
        // Leave the box alone while the user is typing in it, or the caret jumps.
        if (document.activeElement === input) return;
        input.value = signs[k] ?? '';
      });
    },
    setDisabled(disabled) {
      for (const i of inputs) i.disabled = disabled;
      reset.disabled = disabled;
    },
  };
}
