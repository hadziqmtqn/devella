// The free text size the UI offers (prototype, "Ukuran huruf"): any px size from 8 to 200, kept to
// a tenth of a px; the slider covers the usual 8 to 120. − and + step by 1 px below 40 px and by
// 2 px from 40 up. Pure.

/** The smallest and largest size the field takes, px. */
export const FONT_PX_MIN = 8;
export const FONT_PX_MAX = 200;
/** The slider's top end, px: larger sizes are typed. */
export const FONT_PX_SLIDER_MAX = 120;
/** Where − and + start to step by 2 px. */
const BIG = 40;

/** `value` kept to 8–200 px and rounded to 0.1; null when it is not a number. */
export function clampFontPx(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  const kept = Math.min(FONT_PX_MAX, Math.max(FONT_PX_MIN, value));
  return Math.round(kept * 10) / 10;
}

/** The size one press of − (`direction` -1) or + (1) gives from `value`. */
export function stepFontPx(value: number, direction: 1 | -1): number {
  const step = value < BIG ? 1 : 2;
  return clampFontPx(value + direction * step) ?? value;
}

/** Where `value` sits on the slider, 8–120. */
export function sliderFontPx(value: number): number {
  return Math.min(FONT_PX_SLIDER_MAX, Math.max(FONT_PX_MIN, value));
}

/** `value` as the field shows it: at most one decimal. */
export function formatFontPx(value: number): string {
  return String(Math.round(value * 10) / 10);
}

/** What a px stepper (px-stepper.ts) takes: its range, steps and how it shows a value. */
export interface PxRange {
  /** The field's range. */
  readonly min: number;
  readonly max: number;
  /** The slider's top end (larger values are typed). */
  readonly sliderMax: number;
  /** Where − and + and the slider start when the blocks differ. */
  readonly fallback: number;
  /** The slider's step. */
  readonly sliderStep: number;
  /** `value` kept to the range and rounded; null when it is not a number. */
  clamp(value: number): number | null;
  /** One press of − (-1) or + (1) from `value`. */
  step(value: number, direction: 1 | -1): number;
  format(value: number): string;
  /** Starts the gesture key of a slider drag (one undo step). */
  readonly gesture: string;
}

/** The text size's range. */
export const FONT_PX: PxRange = Object.freeze({
  min: FONT_PX_MIN,
  max: FONT_PX_MAX,
  sliderMax: FONT_PX_SLIDER_MAX,
  fallback: 24,
  sliderStep: 1,
  clamp: clampFontPx,
  step: stepFontPx,
  format: formatFontPx,
  gesture: 'font-px',
});
