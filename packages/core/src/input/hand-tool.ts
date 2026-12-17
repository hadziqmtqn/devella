// The hand tool: one finger, the pen or the mouse drags the canvas around instead of drawing or
// selecting, so a touch screen can pan without a second finger (two fingers still zoom and pan,
// as with every tool). It stays picked, like the pen, until another tool is picked.

import type { Gesture, PointerInfo, Tool } from './controller';

/** What the hand tool needs: a pan that follows a drag (InputController.pan). */
export interface HandHost {
  pan(start: PointerInfo): Gesture;
}

export class HandTool implements Tool {
  readonly id = 'hand';
  readonly cursor = 'grab';
  readonly #host: HandHost;

  constructor(host: HandHost) {
    this.#host = host;
  }

  down(pointer: PointerInfo): Gesture {
    return this.#host.pan(pointer);
  }
}
