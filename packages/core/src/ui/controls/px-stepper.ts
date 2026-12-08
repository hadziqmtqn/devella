// The free text size control (prototype `pxStepper`): a px number field (8–200), a slider (8–120)
// and − and + buttons, in one row. Reusable: the bubble shows it in its size chip's row, the
// settings panel in its Text size row, a sub-bubble later.
//
// The slider previews live: every move applies the size with one gesture key, so one drag is one
// undo step. While it is dragged (`live`) its owner must not draw it again, or the drag would
// end. A typed size applies on Enter or when
// the field loses focus; − and + apply at once and leave the control where it is.

import {
  clampFontPx,
  FONT_PX_MAX,
  FONT_PX_MIN,
  FONT_PX_SLIDER_MAX,
  formatFontPx,
  sliderFontPx,
  stepFontPx,
} from './font-px';

export interface PxStepperLabels {
  /** The number field's name. */
  field: string;
  /** Its tooltip, with the range. */
  fieldTip: string;
  /** Shown in the empty field (blocks of different sizes): "px". */
  unit: string;
  slider: string;
  smaller: string;
  larger: string;
}

export interface PxStepperOptions {
  labels: PxStepperLabels;
  /** The size in use, or undefined when the blocks differ. */
  value: number | undefined;
  /** Applies `size`; calls with the same `gesture` are one slider drag (one undo step). */
  apply(size: number, gesture?: string): void;
  /**
   * A slider drag started (true, before its first change) or ended (false). In between, the owner
   * must not draw the control again, or the drag would end.
   */
  live?(dragging: boolean): void;
}

/** The size − and + and the slider start from when the blocks differ. */
const FALLBACK = 24;

/** Drags so far, for a new gesture key each. */
let gestures = 0;

/** Builds the control. */
export function pxStepper(doc: Document, options: PxStepperOptions): HTMLElement {
  const { labels, apply } = options;
  let value = options.value;
  let gesture: string | null = null;

  const box = doc.createElement('div');
  box.className = 'devella-px';

  const field = doc.createElement('input');
  field.type = 'number';
  field.inputMode = 'decimal';
  field.className = 'devella-px-field';
  field.min = String(FONT_PX_MIN);
  field.max = String(FONT_PX_MAX);
  field.step = '1';
  field.placeholder = labels.unit;
  field.value = value === undefined ? '' : formatFontPx(value);
  field.setAttribute('data-id', 'size-px');
  field.setAttribute('aria-label', labels.field);
  field.setAttribute('data-tip', labels.fieldTip);

  const slider = doc.createElement('input');
  slider.type = 'range';
  slider.className = 'devella-px-slider';
  slider.min = String(FONT_PX_MIN);
  slider.max = String(FONT_PX_SLIDER_MAX);
  slider.step = '1';
  slider.setAttribute('data-id', 'size-slider');
  slider.setAttribute('aria-label', labels.slider);

  const showSlider = (v: number) => {
    slider.value = String(sliderFontPx(v));
  };
  showSlider(value ?? FALLBACK);

  const set = (size: number, key?: string) => {
    value = size;
    field.value = formatFontPx(size);
    apply(size, key);
  };

  slider.addEventListener('input', () => {
    if (gesture === null) {
      gesture = `font-px-${++gestures}`;
      options.live?.(true);
    }
    const v = Number(slider.value);
    showSlider(v);
    set(v, gesture);
  });
  slider.addEventListener('change', () => {
    const key = gesture ?? undefined;
    set(Number(slider.value), key);
    gesture = null;
    options.live?.(false);
  });

  // Typing here is not an editor shortcut; Enter applies (the field loses focus, which applies).
  const keys = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return;
    event.stopPropagation();
    if (event.key === 'Enter' && event.target === field) {
      event.preventDefault();
      field.blur();
    }
  };
  field.addEventListener('keydown', keys);
  slider.addEventListener('keydown', keys);
  field.addEventListener('change', () => {
    const typed = field.value.trim() === '' ? null : clampFontPx(Number(field.value));
    if (typed === null) {
      field.value = value === undefined ? '' : formatFontPx(value);
      return;
    }
    showSlider(typed);
    set(typed);
  });

  const stepper = doc.createElement('span');
  stepper.className = 'devella-px-steps';
  const step = (direction: 1 | -1, label: string, text: string) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'devella-bb devella-px-step';
    b.textContent = text;
    b.setAttribute('data-id', direction < 0 ? 'size-smaller' : 'size-larger');
    b.setAttribute('aria-label', label);
    b.setAttribute('data-tip', label);
    b.addEventListener('click', () => {
      const next = stepFontPx(value ?? FALLBACK, direction);
      showSlider(next);
      set(next);
    });
    return b;
  };
  stepper.append(step(-1, labels.smaller, '−'), step(1, labels.larger, '+'));

  box.append(field, slider, stepper);
  return box;
}

/** The control's look: the field, the slider in the selection blue, and the two steps. */
export const PX_STEPPER_STYLE = `
.devella-px { display: flex; align-items: center; gap: 8px; padding: 0 2px; }
.devella-px-field {
  width: 56px; height: 28px; box-sizing: border-box; padding: 0 6px; border-radius: 7px;
  border: 0.5px solid var(--dv-field-line); background: var(--dv-field); color: inherit;
  font: 500 13px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  text-align: center; -moz-appearance: textfield; appearance: textfield;
}
.devella-px-field::-webkit-inner-spin-button, .devella-px-field::-webkit-outer-spin-button {
  -webkit-appearance: none; margin: 0;
}
.devella-px-field:focus { outline: 2px solid var(--dv-sel); outline-offset: 0; }
.devella-px-slider {
  flex: 1 1 auto; width: 120px; min-width: 80px; height: 20px; margin: 0; background: transparent;
  accent-color: var(--dv-sel); cursor: default;
}
.devella-px-slider:focus-visible { outline: 2px solid var(--dv-sel); outline-offset: 2px; }
.devella-px-steps { display: inline-flex; gap: 2px; }
.devella-px-step { font-size: 16px; font-weight: 500; }
`;
