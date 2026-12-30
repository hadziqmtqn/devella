// The free px control (prototype `pxStepper`, `thickStepper`): a px number field, a slider and −
// and + buttons, in one row. Text size by default (field 8–200, slider 8–120); a `range` makes it
// a pen, highlighter or tape thickness (thickness-px.ts). The bubble shows it in its size chip's
// sub-bubble, the settings panel in a row, the tool strip in a chip's sub-bubble.
//
// The slider previews live: every move applies the size with one gesture key, so one drag is one
// undo step. While it is dragged (`live`) its owner must not draw it again, or the drag would
// end. A typed size applies on Enter or when the field loses focus, and there too its owner has to
// wait: the focus is on its way to a control that must still be there. − and + apply at once and
// leave the control where it is.

import { FONT_PX, type PxRange } from './font-px';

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
   * A slider drag started (true, before its first change) or ended (false), or the focus is leaving
   * the field with a typed size (true) and has left (false). In between, the owner must not draw
   * the control again, or the drag would end and the focus be lost.
   */
  live?(dragging: boolean): void;
  /** The range and steps; text size when left out. */
  range?: PxRange;
}

/** Drags so far, for a new gesture key each. */
let gestures = 0;

/** Builds the control. */
export function pxStepper(doc: Document, options: PxStepperOptions): HTMLElement {
  const { labels, apply } = options;
  const range = options.range ?? FONT_PX;
  let value = options.value;
  let gesture: string | null = null;

  const box = doc.createElement('div');
  box.className = 'devella-px';

  const field = doc.createElement('input');
  field.type = 'number';
  field.inputMode = 'decimal';
  field.className = 'devella-px-field';
  field.min = String(range.min);
  field.max = String(range.max);
  field.step = String(range.sliderStep);
  field.placeholder = labels.unit;
  // Its default is the size in use, so a value that differs is being typed.
  field.defaultValue = value === undefined ? '' : range.format(value);
  field.value = field.defaultValue;
  field.setAttribute('data-id', 'size-px');
  field.setAttribute('aria-label', labels.field);
  field.setAttribute('data-tip', labels.fieldTip);

  const slider = doc.createElement('input');
  slider.type = 'range';
  slider.className = 'devella-px-slider';
  slider.min = String(range.min);
  slider.max = String(range.sliderMax);
  slider.step = String(range.sliderStep);
  slider.setAttribute('data-id', 'size-slider');
  slider.setAttribute('aria-label', labels.slider);

  // The track left of the thumb is filled (WebKit and Blink have no part for it): --p.
  const showSlider = (v: number) => {
    const at = Math.min(range.sliderMax, Math.max(range.min, v));
    slider.value = String(at);
    const share = (at - range.min) / (range.sliderMax - range.min);
    slider.style.setProperty('--p', `${(share * 100).toFixed(1)}%`);
  };
  showSlider(value ?? range.fallback);

  const set = (size: number, key?: string) => {
    value = size;
    field.defaultValue = range.format(size);
    field.value = field.defaultValue;
    apply(size, key);
  };

  slider.addEventListener('input', () => {
    if (gesture === null) {
      gesture = `${range.gesture}-${++gestures}`;
      options.live?.(true);
    }
    const v = range.clamp(Number(slider.value)) ?? range.fallback;
    showSlider(v);
    set(v, gesture);
  });
  slider.addEventListener('change', () => {
    const key = gesture ?? undefined;
    set(range.clamp(Number(slider.value)) ?? range.fallback, key);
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
  // The focus has left the field. If a press on the slider took it, that may become a drag, whose
  // end tells the owner.
  const left = () => {
    if (gesture !== null) return;
    if (slider.matches?.(':active')) setTimeout(left, 50);
    else options.live?.(false);
  };
  field.addEventListener('change', () => {
    // Chrome also sends it when the field is taken out of the page; its owner has kept what was
    // typed then (typing.ts).
    if (field.value === field.defaultValue) return;
    const typed = field.value.trim() === '' ? null : range.clamp(Number(field.value));
    if (typed === null) {
      field.value = field.defaultValue;
      return;
    }
    showSlider(typed);
    options.live?.(true);
    set(typed);
    setTimeout(left, 0);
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
      const next = range.step(value ?? range.fallback, direction);
      showSlider(next);
      set(next);
    });
    return b;
  };
  stepper.append(step(-1, labels.smaller, '−'), step(1, labels.larger, '+'));

  box.append(field, slider, stepper);
  return box;
}

/**
 * The control's look (the prototype's `.szc`): a filled px field, a slider that takes the width
 * left (a thin track, filled in the tint up to a round white thumb), and − and + joined in one filled group with a line between them. The bubble's sub-bubble
 * gives it 250 px; in the settings panel it fits the row.
 */
export const PX_STEPPER_STYLE = `
.devella-px { display: flex; align-items: center; gap: 8px; min-width: 0; }
.devella-bar-sub .devella-px { min-width: 250px; }
.devella-px-field {
  flex: none; width: 52px; height: 30px; box-sizing: border-box; padding: 0 4px; margin: 0;
  border: 0; border-radius: 9px; background: var(--dv-fill); color: inherit;
  font: 500 14px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  text-align: center; -moz-appearance: textfield; appearance: textfield;
}
.devella-px-field::placeholder { color: var(--dv-label-2); }
.devella-px-field::-webkit-inner-spin-button, .devella-px-field::-webkit-outer-spin-button {
  -webkit-appearance: none; margin: 0;
}
.devella-px-field:focus { outline: 2px solid var(--dv-sel); outline-offset: 0; }
.devella-px-slider {
  flex: 1 1 0; width: 0; min-width: 60px; height: 30px; margin: 0; padding: 0;
  -webkit-appearance: none; appearance: none; background: transparent; cursor: default;
}
.devella-px-slider::-webkit-slider-runnable-track {
  height: 4px; border-radius: 2px;
  background: linear-gradient(to right, var(--dv-tint) var(--p, 0%), var(--dv-fill) var(--p, 0%));
}
.devella-px-slider::-moz-range-track { height: 4px; border-radius: 2px; background: var(--dv-fill); }
.devella-px-slider::-moz-range-progress { height: 4px; border-radius: 2px; background: var(--dv-tint); }
.devella-px-slider::-webkit-slider-thumb {
  -webkit-appearance: none; width: 24px; height: 24px; margin-top: -10px; border: 0;
  border-radius: 50%; background: #fff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3), 0 0 0 0.5px rgba(0, 0, 0, 0.08);
}
.devella-px-slider::-moz-range-thumb {
  width: 24px; height: 24px; border: 0; border-radius: 50%; background: #fff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
}
.devella-px-slider:focus-visible { outline: 2px solid var(--dv-sel); outline-offset: 2px; }
.devella-px-steps {
  flex: none; display: inline-flex; border-radius: 9px; background: var(--dv-fill);
  overflow: hidden;
}
.devella-px-steps .devella-px-step {
  width: 30px; min-width: 30px; height: 30px; padding: 0; border-radius: 0;
  font-size: 17px; font-weight: 400; line-height: 1;
}
.devella-px-steps .devella-px-step + .devella-px-step { border-left: 0.5px solid var(--dv-sep); }
.devella-px-steps .devella-px-step:hover { background: var(--dv-fill); }
`;
