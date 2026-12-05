// Pen pressure: a stylus reports its own; a mouse or a finger gets one simulated from how fast it
// moves (spec, "Rendering dan input": "Tekanan disimulasikan dari kecepatan gerak"). Slow strokes
// are full and fast ones thin out, as with a real pen. The numbers are the prototype's. Pure.

/** Pressure a stroke starts with when the pointer reports none. */
export const START_PRESSURE = 0.6;
/** How far each new pressure moves toward its target (a low-pass filter), 0–1. */
export const PRESSURE_EASE = 0.3;
const MIN_PRESSURE = 0.25;

/** One pointer sample, as the browser reports it. */
export interface PressureSample {
  /** Client (screen) px. */
  clientX: number;
  clientY: number;
  /** Event time, ms. */
  time: number;
  /** `PointerEvent.pressure` (0 when the device reports none). */
  pressure: number;
  /** True for a stylus (`pointerType === 'pen'`). */
  pen: boolean;
}

/** The pressure a mouse moving at `speed` (screen px per ms) draws with. */
export function speedPressure(speed: number): number {
  return Math.min(1, Math.max(MIN_PRESSURE, 1.1 - speed * 0.5));
}

/** Whether `sample` carries a stylus's own pressure. */
export function hasRealPressure(sample: PressureSample): boolean {
  return sample.pen && sample.pressure > 0;
}

/** Follows one stroke's samples and gives each its pressure, 0–1. */
export class PressureFilter {
  #last: PressureSample;
  #pressure: number;

  constructor(first: PressureSample) {
    this.#last = first;
    this.#pressure = hasRealPressure(first) ? first.pressure : START_PRESSURE;
  }

  /** The pressure of the first sample. */
  get first(): number {
    return this.#pressure;
  }

  /** The pressure at `sample`, eased from the one before. */
  next(sample: PressureSample): number {
    const last = this.#last;
    const dt = Math.max(1, sample.time - last.time);
    const speed = Math.hypot(sample.clientX - last.clientX, sample.clientY - last.clientY) / dt;
    const target = hasRealPressure(sample) ? sample.pressure : speedPressure(speed);
    this.#pressure += (target - this.#pressure) * PRESSURE_EASE;
    this.#last = sample;
    return this.#pressure;
  }
}
