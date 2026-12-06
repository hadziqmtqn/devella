// The canvas's input in reading mode, in place of the picked tool: a click on a link, checkbox or
// cover acts at once; a sideways swipe or a tap on the outer thirds turns the page; the wheel
// turns it too. Nothing pans, zooms, selects or moves.

import type { Gesture, PointerInfo, Tool } from '../input/controller';
import type { BlockAction } from '../todo';
import { type PageTurn, pressTurn, WheelTurns } from './navigation';

export interface ReadingToolHost {
  /** What a click at world point `at` does, or null. */
  actionAt(at: PointerInfo['world']): BlockAction | null;
  /** The canvas width in px, or 0 before it is laid out. */
  width(): number;
  turn(turn: PageTurn): void;
  /** Ms, for the wheel. */
  now(): number;
}

const idle: Gesture = { move() {}, end() {}, cancel() {} };

export class ReadingTool implements Tool {
  readonly id = 'reading';
  readonly pans = false;
  cursor = '';
  readonly #host: ReadingToolHost;
  readonly #wheel = new WheelTurns();

  constructor(host: ReadingToolHost) {
    this.#host = host;
  }

  down(pointer: PointerInfo): Gesture | null {
    const host = this.#host;
    const action = host.actionAt(pointer.world);
    if (action) {
      action.run();
      return idle;
    }
    const start = pointer.screen;
    return {
      move() {},
      end: ({ screen }) => {
        const turn = pressTurn(screen.x - start.x, screen.y - start.y, screen.x, host.width());
        if (turn) host.turn(turn);
      },
      cancel() {},
    };
  }

  hover(pointer: PointerInfo): void {
    this.cursor = this.#host.actionAt(pointer.world)?.cursor ?? '';
  }

  wheel(event: WheelEvent): boolean {
    // Ctrl/Cmd + wheel (and a pinch, which browsers send as one) neither zooms nor turns.
    if (event.ctrlKey || event.metaKey) return true;
    const turn = this.#wheel.wheel(event, this.#host.now());
    if (turn) this.#host.turn(turn);
    return true;
  }
}
